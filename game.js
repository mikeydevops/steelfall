/* Steelfall campaign rules. No DOM. */
(function (root) {
'use strict';
var SF = root.SF = root.SF || {};
var D = SF.D, Sim = SF.Sim, T = D.TUNE;
var Game = SF.Game = {};
Game.KEY = 'steelfall-save-v1';
Game.ROSTER_CAP = 12;
Game.SLOTS = 4;

function grand(G) { G.rc = (G.rc || 0) + 1; return Sim.mkRng(((G.seed * 7919) ^ (G.rc * 104729)) >>> 0)(); }
function pick(G, list) { return list[Math.floor(grand(G) * list.length)]; }
function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

Game.newTrooper = function (G, cls, lvl) {
  var name, guard = 0;
  do { name = pick(G, D.FIRST) + ' ' + pick(G, D.LAST); }
  while (guard++ < 20 && G.roster.some(function (t) { return t.name === name; }));
  lvl = lvl || 1;
  return Game.enrich({ id: G.nextId++, name: name, cls: cls, lvl: lvl, xp: T.xpLvl[lvl - 1] || 0, trait: pick(G, D.TRAIT_KEYS), out: 0, kills: 0, drops: 0, healed: 0, revives: 0, off: 0 });
};

/* ---- attributes, background, personality, feats ---- */
/* worked out from who the trooper is, so it is the same every time and a save from before this existed gains it too */
Game.baseAttr = function (t) {
  var base = D.CLASS_ATTR[t.cls], tilt = (D.BACKS[t.back] || { attr: {} }).attr, out = {};
  D.ATTR_LIST.forEach(function (k) { out[k] = Math.max(1, Math.min(D.ATTR_MAX, base[k] + (tilt[k] || 0) + ((t.gift && t.gift[k]) || 0))); });
  return out;
};
Game.enrich = function (t) {
  var seed = t.name + '|' + t.id;
  if (!D.BACKS[t.back]) t.back = D.BACK_LIST[hash('back ' + seed) % D.BACK_LIST.length];
  if (!D.PERS[t.pers]) t.pers = D.PERS_LIST[hash('mind ' + seed) % D.PERS_LIST.length];
  if (!t.attr) { t.attr = Game.baseAttr(t); t.spent = 0; }
  t.spent = t.spent || 0; t.grief = t.grief || 0;
  t.feats = (t.feats || []).filter(function (f) { return D.FEATS[f]; });
  return t;
};
Game.ptsLeft = function (t) { return Math.max(0, D.PTS_PER_LVL * (t.lvl - 1) - (t.spent || 0)); };
Game.featsLeft = function (t) { return Math.max(0, Math.floor(t.lvl / 2) - (t.feats || []).length); };
/* attributes at their ceiling and feats nobody can take do not count as a choice waiting */
Game.waiting = function (t) {
  var pts = D.ATTR_LIST.some(function (k) { return t.attr[k] < D.ATTR_MAX; }) ? Game.ptsLeft(t) : 0;
  var fe = Game.featsLeft(t) && D.FEAT_LIST.some(function (f) { return !Game.featBlock(t, f); }) ? Game.featsLeft(t) : 0;
  return { pts: pts, feats: fe, any: pts > 0 || fe > 0 };
};
Game.raise = function (t, k) {
  if (!D.ATTR[k]) return 'No such attribute';
  if (!Game.ptsLeft(t)) return 'No attribute points left';
  if (t.attr[k] >= D.ATTR_MAX) return D.ATTR[k].name + ' is as high as it goes';
  t.attr[k]++; t.spent = (t.spent || 0) + 1;
  return '';
};
/* why a feat cannot be taken, or '' */
Game.featBlock = function (t, f) {
  var q = D.FEATS[f], k;
  if (!q) return 'No such feat';
  if (t.feats.indexOf(f) >= 0) return 'Already taken';
  if (q.cls && q.cls !== t.cls) return D.CLASSES[q.cls].name + ' only';
  if (q.need && t.feats.indexOf(q.need) < 0) return 'Needs ' + D.FEATS[q.need].name;
  for (k in q.req || {}) if (t.attr[k] < q.req[k]) return 'Needs ' + D.ATTR[k].name + ' ' + q.req[k];
  if (D.CLASSES[t.cls].melee && (f === 'steady' || f === 'cover')) return 'Not for a melee fighter';
  return '';
};
Game.takeFeat = function (t, f) {
  var why = Game.featBlock(t, f);
  if (why) return why;
  if (!Game.featsLeft(t)) return 'No feat to choose yet';
  t.feats.push(f);
  return '';
};
Game.retrain = function (G, id) {
  var t = Game.byId(G, id);
  if (!t) return 'Gone';
  if (!t.spent && !t.feats.length) return 'Nothing to take back';
  if (G.rq < T.retrain) return 'Not enough requisition';
  G.rq -= T.retrain; t.attr = Game.baseAttr(t); t.spent = 0; t.feats = [];
  if (Game.autoOn(G)) t.hand = true;      /* retraining is for building by hand, so auto level up leaves this one alone */
  return '';
};
/* a sensible build for a class, for anyone who does not want to choose */
var FEAT_PICK = ['killer', 'tough', 'quickdraw', 'devast', 'adren', 'steady', 'giant', 'wind', 'ironwill', 'first', 'fleet', 'drill', 'lucky', 'study'];
Game.autoBuild = function (t) {
  var main = D.CLASS_ATTR[t.cls].main, base = D.CLASS_ATTR[t.cls], guard = 0;
  var w = { str: 0.4, aim: 0.5, agi: 1.3, grt: 2.3, wit: 0.9, nrv: 1 };
  w[main] += 2.6;
  if (t.cls === 'medic' || t.cls === 'engineer' || t.cls === 'scout') w.wit += 0.9;
  if (main === 'aim') w.aim += 0.2;
  while (Game.ptsLeft(t) && guard++ < 60) {
    var best = null, bs = -1;
    D.ATTR_LIST.forEach(function (k) {
      if (t.attr[k] >= D.ATTR_MAX) return;
      var sc = w[k] / (1 + Math.max(0, t.attr[k] - base[k]) * 0.45);
      if (sc > bs) { bs = sc; best = k; }
    });
    if (!best || Game.raise(t, best)) break;
  }
  var own = D.FEAT_LIST.filter(function (f) { return D.FEATS[f].cls === t.cls; }), list = own.concat(FEAT_PICK, D.FEAT_LIST);
  /* one class feat, then general ones, then the other class feat */
  list = [own[0]].concat(FEAT_PICK.slice(0, 3), [own[1]], FEAT_PICK.slice(3), D.FEAT_LIST);
  guard = 0;
  while (Game.featsLeft(t) && guard++ < 12) {
    var f = list.filter(function (q) { return q && !Game.featBlock(t, q); })[0];
    if (!f) break;
    t.feats.push(f);
  }
  return t;
};
Game.spendAll = function (G) {
  var n = 0;
  G.roster.forEach(function (t) { if (Game.waiting(t).any) { Game.autoBuild(t); n++; } });
  return n;
};
/* Auto level up: points, feats and a free augment slot are filled as they are earned, unless the company is set to
   choose by hand (G.autoLvl false) or one trooper is (t.hand). Augments only ever come off the shelf: it never spends RQ. */
Game.autoOn = function (G) { return G.autoLvl !== false; };
function shelfFit(G, t) {
  var stock = G.augStock || {}, got = [], fk = D.WORLDS[Math.min(G.world || 0, D.WORLDS.length - 1)].faction;
  var order = ((FAC_PLAN[fk] || {}).aug || []).concat(D.AUGMENT_ORDER);
  t.aug = t.aug || [];
  while (t.aug.length < Game.augSlots(t)) {
    var k = order.filter(function (q) { return stock[q] > 0 && t.aug.indexOf(q) < 0; })[0];
    if (!k || Game.fit(G, t.id, k)) break;
    got.push(D.AUGMENTS[k].name);
  }
  return got;
}
/* returns what was chosen, one entry per trooper: { id, name, text } */
Game.autoLevel = function (G, only) {
  var out = [];
  if (!Game.autoOn(G)) return out;
  G.roster.forEach(function (t) {
    if (t.hand || (only && t.id !== only)) return;
    var was = {}, f0 = t.feats.length, say = [];
    if (Game.waiting(t).any) {
      D.ATTR_LIST.forEach(function (k) { was[k] = t.attr[k]; });
      Game.autoBuild(t);
      D.ATTR_LIST.forEach(function (k) { if (t.attr[k] > was[k]) say.push(D.ATTR[k].name + ' +' + (t.attr[k] - was[k])); });
      t.feats.slice(f0).forEach(function (f) { say.push(D.FEATS[f].name); });
    }
    shelfFit(G, t).forEach(function (n) { say.push(n + ' fitted'); });
    if (say.length) out.push({ id: t.id, name: t.name, text: say.join(', ') });
  });
  return out;
};
Game.setAuto = function (G, on) { G.autoLvl = !!on; return Game.autoLevel(G); };

/* Auto hire: after a drop or a day, recruits fill the barracks up to the seats on the ship (every pod, the reserve rail and
   two spare beds) while at least T.autoKeep RQ stays in the bank. What the company lacks comes first. */
Game.hireTarget = function (G) { return Math.min(Game.rosterCap(G), Game.podCap(G) * Game.pods(G) + Game.resCap(G) + 2); };
Game.autoHire = function (G) {
  var out = [], guard = 0;
  if (!G.autoHire || G.skirmish) return out;
  var core = ['medic', 'heavy', 'sniper', 'vanguard'];
  while (G.roster.length < Game.hireTarget(G) && guard++ < 40) {
    var n = {}, meds = 0;
    G.roster.forEach(function (t) { n[t.cls] = (n[t.cls] || 0) + 1; if (t.cls === 'medic') meds++; });
    var wantMed = meds < Math.ceil(Game.hireTarget(G) / 6);
    var pick = -1, ps = -1e9;
    G.pool.forEach(function (t, i) {
      if (G.rq - t.price < T.autoKeep) return;
      var s = (core.indexOf(t.cls) >= 0 && !n[t.cls] ? 100 : 0) + (t.cls === 'medic' && wantMed ? 60 : 0) - 12 * (n[t.cls] || 0) + 5 * t.lvl - t.price / 40;
      if (s > ps) { ps = s; pick = i; }
    });
    if (pick < 0) break;
    var who = G.pool[pick], name = who.name + ' (' + D.CLASSES[who.cls].name + ', level ' + who.lvl + ', ' + who.price + ' RQ)';
    if (Game.recruit(G, pick)) break;
    out.push(name);
  }
  return out;
};
/* Auto equip: an empty gear slot takes the best fitting item off the shelf, or else the item that suits the class
   while at least T.autoKeep RQ stays in the bank; a free augment slot takes one off the shelf. Upgrades stay yours. */
Game.autoEquip = function (G) {
  var out = [];
  if (!G.autoEquip || G.skirmish) return out;
  G.roster.slice().sort(function (a, c) { return c.lvl - a.lvl || a.id - c.id; }).forEach(function (t) {
    var say = [], gs = Game.gearOf(t), pref = D.GEAR_PREF[t.cls] || [];
    D.GEAR_SLOT_ORDER.forEach(function (s, si) {
      if (gs[s]) return;
      var best = -1, bl = -1;
      (G.gearShelf || []).forEach(function (q, i) {
        if (!D.GEAR[q.k] || D.GEAR[q.k].slot !== s) return;
        var v = q.l + (pref.indexOf(q.k) >= 0 ? 0.5 : 0);
        if (v > bl) { bl = v; best = i; }
      });
      if (best >= 0) { var q = G.gearShelf[best]; if (!Game.gearFit(G, t.id, best)) say.push(D.GEAR[q.k].name + ' ' + q.l + ' from the shelf'); return; }
      var k = pref[si];
      if (k && G.rq - D.GEAR_COST.buy >= T.autoKeep && !Game.gearBuy(G, t.id, k)) say.push(D.GEAR[k].name + ' bought');
    });
    shelfFit(G, t).forEach(function (nm) { say.push(nm + ' fitted'); });
    var mb = 0;
    while ((t.meds || 0) < T.autoMeds && G.rq - T.medCost >= T.autoKeep && !Game.medBuy(G, t.id)) mb++;
    if (mb) say.push(mb + ' medipack' + (mb > 1 ? 's' : '') + ' bought');
    if (say.length) out.push({ id: t.id, name: t.name, text: say.join(', ') });
  });
  return out;
};
/* medipacks: bought aboard and carried into the drop, two to a pouch; the ones not used come home */
Game.medBuy = function (G, id) {
  var t = Game.byId(G, id);
  if (!t) return 'Gone';
  if ((t.meds || 0) >= T.medCarry) return 'The pouch is full';
  if (G.rq < T.medCost) return 'Not enough requisition';
  G.rq -= T.medCost; t.meds = (t.meds || 0) + 1;
  return '';
};
Game.setAutoHire = function (G, on) { G.autoHire = !!on; return Game.autoHire(G); };
Game.setAutoEquip = function (G, on) { G.autoEquip = !!on; return Game.autoEquip(G); };

/* Auto augment: after a drop or a day every free augment slot is filled, from the shelf first, then bought: what suits
   the class, then what suits the world ahead, while at least T.autoKeep RQ stays in the bank. Off until switched on. */
Game.augPlan = function (G, t) {
  var fk = D.WORLDS[Math.min(G.world || 0, D.WORLDS.length - 1)].faction, seen = {};
  return (D.AUG_PREF[t.cls] || []).concat((FAC_PLAN[fk] || {}).aug || [], D.AUGMENT_ORDER).filter(function (k) { if (seen[k] || !D.AUGMENTS[k]) return false; seen[k] = 1; return true; });
};
Game.autoAugment = function (G) {
  var out = [];
  if (!G.autoAug || G.skirmish) return out;
  G.roster.slice().sort(function (a, c) { return c.lvl - a.lvl || (c.off || 0) - (a.off || 0) || a.id - c.id; }).forEach(function (t) {
    var say = [], guard = 0, stock;
    t.aug = t.aug || [];
    while (t.aug.length < Game.augSlots(t) && guard++ < 8) {
      stock = G.augStock || {};
      var plan = Game.augPlan(G, t).filter(function (q) { return t.aug.indexOf(q) < 0; });
      var k = plan.filter(function (q) { return stock[q] > 0; })[0], bought = false;
      if (!k) { k = plan.slice(0, 3).filter(function (q) { return G.rq - D.AUGMENTS[q].cost >= T.autoKeep; })[0]; bought = true; }
      if (!k || Game.fit(G, t.id, k)) break;
      say.push(D.AUGMENTS[k].name + (bought ? ' bought' : ' from the shelf'));
    }
    if (say.length) out.push({ id: t.id, name: t.name, text: say.join(', ') });
  });
  return out;
};
Game.setAutoAug = function (G, on) { G.autoAug = !!on; return Game.autoAugment(G); };

/* Auto promote: after a drop or a day, every trooper who may take the next commission takes it. Steps their experience
   pays for are taken as far as they go; then one paid step a trooper, while T.autoKeep RQ stays in the bank. The highest
   level first. NCO ranks still come from level alone. Off until switched on. */
Game.autoPromote = function (G) {
  var out = [];
  if (!G.autoPromo || G.skirmish) return out;
  G.roster.slice().sort(function (a, c) { return c.lvl - a.lvl || c.xp - a.xp || a.id - c.id; }).forEach(function (t) {
    var from = Game.rankName(t), off0 = t.off || 0, guard = 0, c;
    while (guard++ < 8 && Game.commissionCost(t) === 0) if (Game.commission(G, t.id)) break;
    c = Game.commissionCost(t);
    if (c && G.rq - c >= T.autoKeep) Game.commission(G, t.id);
    if ((t.off || 0) > off0) out.push({ id: t.id, name: t.name, text: from + ' to ' + Game.rankName(t) });
  });
  return out;
};
Game.setAutoPromote = function (G, on) { G.autoPromo = !!on; return Game.autoPromote(G); };

/* Auto upgrade: after a drop or a day, the cheapest upgrade in the company is bought, again and again, so the whole company
   rises together: a level on a fitted gear item, or a level of up-armor for the classes in D.UPARMOR.auto. It stops while
   T.autoUpKeep RQ stays in the bank, so the bank still fills for ship fittings. Off until switched on. */
Game.upgradeNext = function (G) {
  var best = null;
  G.roster.forEach(function (t) {
    var gs = Game.gearOf(t);
    D.GEAR_SLOT_ORDER.forEach(function (s) {
      var it = gs[s];
      if (!it || !D.GEAR[it.k]) return;
      var c = Game.gearUpCost(it);
      if (!best || c < best.cost || (c === best.cost && t.lvl > best.t.lvl)) best = { t: t, slot: s, cost: c };
    });
    if (D.UPARMOR.auto.indexOf(t.cls) >= 0 && (t.ua || 0) < D.UPARMOR.max) {
      var u = Game.uaCost(t);
      if (!best || u < best.cost || (u === best.cost && t.lvl > best.t.lvl)) best = { t: t, slot: 'ua', cost: u };
    }
  });
  return best;
};
Game.autoUpgrade = function (G) {
  var out = [], got = {}, guard = 0, nx;
  if (!G.autoUp || G.skirmish) return out;
  if (G.autoBuy) return out;      /* with Auto purchase on, gear takes its turn in that plan */
  while (guard++ < 300 && (nx = Game.upgradeNext(G)) && G.rq - nx.cost >= T.autoUpKeep) {
    var t = nx.t, k = t.id + ':' + nx.slot, it = nx.slot === 'ua' ? null : Game.gearOf(t)[nx.slot];
    if (!got[k]) got[k] = { t: t, slot: nx.slot, from: it ? it.l || 1 : t.ua || 0 };
    if (nx.slot === 'ua' ? Game.upArmor(G, t.id) : Game.gearUp(G, t.id, nx.slot)) break;
  }
  var by = {};
  Object.keys(got).forEach(function (k) {
    var q = got[k], t = q.t, it = q.slot === 'ua' ? null : Game.gearOf(t)[q.slot];
    var line = it ? D.GEAR[it.k].name + ' ' + q.from + ' to ' + it.l + (Game.gearEvo(it) && Game.gearEvo(it) !== Game.gearEvo({ k: it.k, l: q.from }) ? ' (' + Game.gearEvo(it) + ')' : '') : 'Up-armor to ' + Game.uaName(t.ua);
    (by[t.id] = by[t.id] || { id: t.id, name: t.name, text: [] }).text.push(line);
  });
  Object.keys(by).forEach(function (id) { out.push({ id: by[id].id, name: by[id].name, text: by[id].text.join(', ') }); });
  return out;
};
Game.setAutoUpgrade = function (G, on) {
  G.autoUp = !!on;
  return G.autoBuy ? Game.autoPurchase(G).filter(function (a) { return a.kind === 'gear'; }) : Game.autoUpgrade(G);
};
/* ---- Buy all and Auto purchase: ship fittings and call-in levels, in an order the player steers ----
   An entry is a ship fitting ('fit:<id>') or a call-in ('call:<id>'); while Auto upgrade is on, 'gear' stands for the company's
   cheapest gear or up-armor upgrade too. Each entry has a priority (D.BUY_PRI). One never set is Normal, except a call-in that is
   not carried on drops, which is Skip until set. The order is by price times the priority's weight, lowest first. */
Game.buyKeys = function () {
  return D.UPGRADE_ORDER.map(function (k) { return 'fit:' + k; }).concat(D.SUPPORT_ORDER.map(function (k) { return 'call:' + k; }));
};
Game.buyPri = function (G, key) {
  var p = G.buyPri && G.buyPri[key];
  if (p && D.BUY_PRI[p]) return p;
  if (key.indexOf('call:') === 0 && (G.slots || []).indexOf(key.slice(5)) < 0) return 'skip';
  return 'normal';
};
Game.buyPriSet = function (G, key) { return !!(G.buyPri && G.buyPri[key] && D.BUY_PRI[G.buyPri[key]]); };
Game.setBuyPri = function (G, key, p) {
  G.buyPri = G.buyPri || {};
  if (p && D.BUY_PRI[p]) G.buyPri[key] = p; else delete G.buyPri[key];
};
/* the next thing an entry would buy, { key, kind: fit, evo, call or gear, id, name, cost }, or null when it has nothing to buy */
Game.buyNext = function (G, key) {
  var id, l, mx, u, n, s;
  if (key === 'gear') {
    var g = Game.upgradeNext(G), it;
    if (!g) return null;
    it = g.slot === 'ua' ? null : Game.gearOf(g.t)[g.slot];
    return { key: key, kind: 'gear', id: g.t.id, name: g.t.name + ': ' + (it ? D.GEAR[it.k].name + ' to level ' + ((it.l || 1) + 1) : 'up-armor to ' + Game.uaName((g.t.ua || 0) + 1)), cost: g.cost };
  }
  if (key.indexOf('fit:') === 0) {
    id = key.slice(4); u = D.UPGRADES[id];
    if (!u || (u.need && !G.ups[u.need])) return null;
    l = Game.upLvl(G, id); mx = Game.upMax(id);
    if (!mx || l < mx) return { key: key, kind: 'fit', id: id, name: l ? u.name + ' level ' + (l + 1) : 'Fit ' + u.name, cost: Game.upCost(G, id) };
    n = Game.fevo(G, id);
    if (D.FIT_EVO[id] && n < 2) return { key: key, kind: 'evo', id: id, name: u.name + ': evolve to ' + D.FIT_EVO[id][n][0], cost: Game.fevoCost(G, id) };
    return null;
  }
  id = key.slice(5); s = D.SUPPORT[id];
  if (!s || !G.unlocked[id]) return null;      /* clearing a call-in for use stays a choice made by hand */
  l = Game.cupLvl(G, id);
  return { key: key, kind: 'call', id: id, name: s.name + ' level ' + (l + 1) + (D.CUP.evo.indexOf(l + 1) >= 0 ? ', an evolution' : ''), cost: Game.cupCost(G, id) };
};
/* every entry's next purchase, not on Skip, in the order they come: price times weight, then fittings before call-ins */
Game.buyPlan = function (G, withGear) {
  var keys = Game.buyKeys(), out = [];
  if (withGear) keys.push('gear');
  keys.forEach(function (k, i) {
    var p = Game.buyPri(G, k), nx;
    if (p === 'skip' || !(nx = Game.buyNext(G, k))) return;
    nx.pri = p; nx.score = nx.cost * D.BUY_PRI[p].w; nx.i = i;
    out.push(nx);
  });
  out.sort(function (a, c) { return a.score - c.score || a.i - c.i; });
  return out;
};
Game.buyDo = function (G, nx) {
  if (nx.kind === 'fit') return Game.buy(G, nx.id);
  if (nx.kind === 'evo') return Game.fevoBuy(G, nx.id);
  if (nx.kind === 'call') return Game.cupBuy(G, nx.id);
  var g = Game.upgradeNext(G);
  if (!g) return 'Nothing to upgrade';
  if (G.rq < g.cost) return 'Not enough requisition';
  return (g.slot === 'ua' ? Game.upArmor(G, g.t.id) : Game.gearUp(G, g.t.id, g.slot)) || '';
};
/* Buy all: the next step of every fitting and call-in not on Skip, once each, in plan order, as far as the requisition goes */
Game.buyAllList = function (G) {
  var rq = G.rq, buy = [], short = [];
  Game.buyPlan(G, false).forEach(function (nx) { if (nx.cost <= rq) { rq -= nx.cost; buy.push(nx); } else short.push(nx); });
  return { buy: buy, short: short, total: G.rq - rq, left: rq };
};
Game.buyAll = function (G) {
  var done = [];
  Game.buyAllList(G).buy.forEach(function (nx) { var c = G.rq; if (!Game.buyDo(G, nx)) done.push({ name: nx.name, cost: c - G.rq, kind: nx.kind }); });
  return done;
};
/* Auto purchase: after a drop or a day, the plan's first purchase is bought, again and again, while T.autoBuyKeep RQ stays in
   the bank. When the first costs more than that leaves, it is saved for (G.buySave) and nothing below it is bought. With Auto
   upgrade on, gear and up-armor take their turn in the same plan, and Auto upgrade does not spend on its own. Off until switched on. */
Game.autoPurchase = function (G) {
  var out = [], guard = 0, nx, c;
  G.buySave = null;
  if (!G.autoBuy || G.skirmish) return out;
  while (guard++ < 400 && (nx = Game.buyPlan(G, !!G.autoUp)[0])) {
    if (G.rq - nx.cost < T.autoBuyKeep) { G.buySave = { name: nx.name, cost: nx.cost, kind: nx.kind }; break; }
    c = G.rq;
    if (Game.buyDo(G, nx)) break;
    out.push({ name: nx.name, cost: c - G.rq, kind: nx.kind });
  }
  return out;
};
Game.setAutoBuy = function (G, on) { G.autoBuy = !!on; if (!G.autoBuy) G.buySave = null; return Game.autoPurchase(G); };

/* ---- shipboard training ---- */
/* Every fit trooper who stays aboard drills on each day that passes, for experience up to the drill cap. Levels past the
   cap come only from drops. A trooper on a cross-training course spends the day on that instead. Drills are on until
   switched off; a skirmish company does not train. */
Game.drillOn = function (G) { return G.drills !== false; };
Game.setDrills = function (G, on) { G.drills = !!on; };
Game.drillCap = function (G) { return Math.min(D.LVL_MAX, T.drillCap + Game.upLvl(G, 'trainer') + (Game.fevo(G, 'trainer') >= 2 ? 1 : 0)); };      /* Live fire range */
Game.drillXp = function (G) { return Math.round(T.drillXp * (1 + T.drillMore * Game.upLvl(G, 'trainer')) * (Game.fevo(G, 'trainer') >= 1 ? 1 + D.FIT_NUM.drill : 1)); };      /* Sim pods */
/* the experience drills can still give this trooper: up to the start of the cap level and no further */
Game.drillRoom = function (G, t) { var cap = Game.drillCap(G); return t.lvl >= cap ? 0 : Math.max(0, T.xpLvl[cap - 1] - t.xp); };
/* cross-training: a second class's ability, learned aboard over T.crossDays days for T.crossCost RQ */
Game.crossList = function (t) { return D.CLASS_ORDER.filter(function (k) { return k !== t.cls && D.CROSS_NO.indexOf(k) < 0; }); };
Game.crossBlock = function (G, t, k) {
  if (!t) return 'Gone';
  if (t.cls === 'walker') return 'A Strider crew cannot cross-train';
  if (!D.CLASSES[k] || k === t.cls) return 'No such class';
  if (D.CROSS_NO.indexOf(k) >= 0) return D.CLASSES[k].name + ' cannot be taught';
  if (t.x2 === k) return 'Already learned';
  if (t.xc && t.xc.k === k) return 'Already on that course';
  if (t.lvl < T.crossLvl) return 'Needs level ' + T.crossLvl + ', ' + D.RANK_NAME[T.crossLvl - 1];
  if (G.rq < T.crossCost) return 'Not enough requisition';
  return '';
};
Game.crossStart = function (G, id, k) {
  var t = Game.byId(G, id), why = Game.crossBlock(G, t, k);
  if (why) return why;
  G.rq -= T.crossCost; t.xc = { k: k, d: 0 };      /* a second class already learned stays until the new one is */
  return '';
};
Game.crossStop = function (G, id) { var t = Game.byId(G, id); if (!t || !t.xc) return 'Not on a course'; delete t.xc; return ''; };
function train(G, onDrop) {
  var out = [];
  if (G.skirmish) return out;
  var per = Game.drillXp(G);
  G.roster.forEach(function (t) {
    if (t.out > 0 || (onDrop && onDrop[t.id])) return;
    if (t.xc && D.CLASSES[t.xc.k]) {
      t.xc.d++;
      if (t.xc.d >= T.crossDays) {
        t.x2 = t.xc.k; delete t.xc;
        out.push({ id: t.id, name: t.name, text: 'cross-trained as ' + D.CLASSES[t.x2].name + ': ' + D.CLASSES[t.x2].ab.name + ' learned' });
      } else out.push({ id: t.id, name: t.name, text: 'cross-training as ' + D.CLASSES[t.xc.k].name + ', day ' + t.xc.d + ' of ' + T.crossDays });
      return;
    }
    if (!Game.drillOn(G)) return;
    var n = Math.min(per, Game.drillRoom(G, t));
    if (n <= 0) return;
    var up = Game.gainXp(t, n);
    out.push({ id: t.id, name: t.name, text: 'drilled, +' + n + ' XP' + (up ? ', now level ' + t.lvl + ', ' + Game.rankName(t) : '') });
  });
  return out;
}

/* ---- up-armor: heavier plate on one trooper, level by level ---- */
Game.uaCost = function (t) { return Math.round(D.UPARMOR.cost * Math.pow(D.UPARMOR.grow, t.ua || 0)); };
Game.uaName = function (l) { return l > 0 ? D.UPARMOR.names[Math.min(l, D.UPARMOR.names.length) - 1] : 'Standard plate'; };
Game.uaText = function (l) {
  var U = D.UPARMOR;
  if (!l) return 'No up-armor';
  return '+' + Math.round(U.hp * l * 100) + '% health, ' + Math.round((1 - Math.pow(1 - U.taken, l)) * 100) + '% less damage taken, ' + Math.round(U.spd * l * 1000) / 10 + '% slower' + (l >= U.heavyAt ? ', counts as armored' : '');
};
Game.upArmor = function (G, id) {
  var t = Game.byId(G, id);
  if (!t) return 'Gone';
  if ((t.ua || 0) >= D.UPARMOR.max) return 'Already ' + Game.uaName(D.UPARMOR.max);
  var c = Game.uaCost(t);
  if (G.rq < c) return 'Not enough requisition';
  G.rq -= c; t.ua = (t.ua || 0) + 1;
  return '';
};
/* one trooper built by hand while the rest stay automatic */
Game.setHand = function (G, id, hand) {
  var t = Game.byId(G, id);
  if (!t) return [];
  if (hand) { t.hand = true; return []; }
  delete t.hand;
  return Game.autoLevel(G, id);
};
/* the numbers on the character sheet; o tries attributes or feats before they are chosen */
Game.numbers = function (G, t, o) {
  var c = D.CLASSES[t.cls], tr = D.TRAITS[t.trait] || {}, ups = G.ups || {}, bd = Sim.build(t, o), lv = t.lvl;
  var hp = c.hp * (1 + T.lvlHp * (lv - 1)) * D.upMul.plate(ups) * (tr.hp || 1) * bd.hp;
  var dm = c.dmg * (1 + T.lvlDmg * (lv - 1)) * D.upMul.arm(ups) * bd.dmg;
  var rate = c.rate * (tr.rate || 1) * bd.rate, acc = Math.max(0.3, Math.min(1, c.acc + bd.acc));
  return [
    { k: 'hp', name: 'Health', v: Math.round(hp) },
    { k: 'dmg', name: 'Damage', v: Math.round(dm * 10) / 10 },
    { k: 'rate', name: 'Shots a second', v: Math.round(rate * 100) / 100 },
    { k: 'acc', name: 'Accuracy', v: Math.round(acc * 100), u: '%' },
    { k: 'crit', name: 'Double hits', v: Math.round(bd.crit * 100), u: '%' },
    { k: 'spd', name: 'Speed', v: Math.round(c.spd * (tr.spd || 1) * bd.spd) },
    { k: 'range', name: 'Reach', v: Math.round(c.range * (tr.range || 1) * (c.melee ? 1 : bd.range)) },
    { k: 'cd', name: c.ab.name + ' every', v: Math.round(c.ab.cd * (lv >= 3 ? 0.75 : 1) * bd.cd * 10) / 10, u: ' s', low: 1 },
    { k: 'taken', name: 'Damage taken', v: Math.round(bd.taken * 100), u: '%', low: 1 },
    { k: 'shake', name: 'Shaken by a loss', v: bd.steady || bd.fury ? 0 : Math.round(100 * Math.max(0.04, Math.min(0.8, T.shakeBase - D.ATTR_PER.nrvShake * (bd.nerve - 5)))), u: '%', low: 1 },
    { k: 'heal', name: 'Healing and gadgets', v: Math.round(bd.heal * 100), u: '%' }
  ].concat(bd.shield > 0 ? [{ k: 'shield', name: 'Shield', v: Math.round(hp * Math.min(1, bd.shield)) }] : [],
    t.x2 && D.CLASSES[t.x2] ? [{ k: 'cd2', name: D.CLASSES[t.x2].ab.name + ' every', v: Math.round(D.CLASSES[t.x2].ab.cd * T.crossCd * Sim.build(t, { feats: (t.feats || []).filter(function (f) { return D.FEATS[f] && !D.FEATS[f].cls; }) }).cd * 10) / 10, u: ' s', low: 1 }] : [],
    [{ k: 'armor', name: 'Armor', v: bd.heavy || c.armor === 'armored' ? 'Armored' : 'Light' }]);
};
/* what would change: only the numbers that move */
Game.preview = function (G, t, o) {
  var a = Game.numbers(G, t), b = Game.numbers(G, t, o);
  return a.map(function (x, i) { return { name: x.name, from: x.v, to: b[i].v, u: x.u || '', better: x.low ? b[i].v < x.v : b[i].v > x.v }; }).filter(function (x) { return x.from !== x.to; });
};

/* ---- bonds ---- */
Game.bondsOf = function (G, t) {
  return G.roster.filter(function (q) { return q.id !== t.id; }).map(function (q) { return { t: q, n: (G.bonds && G.bonds[Sim.bondKey(t.id, q.id)]) || 0, state: Sim.bondState(G.bonds, t.id, q.id) }; })
    .filter(function (x) { return x.n; }).sort(function (a, b) { return Math.abs(b.n) - Math.abs(a.n) || a.t.id - b.t.id; });
};
Game.clash = function (a, b) { var A = D.PERS[a.pers], B = D.PERS[b.pers]; return A.clash.indexOf(b.pers) >= 0 || B.clash.indexOf(a.pers) >= 0; };
Game.likes = function (a, b) { var A = D.PERS[a.pers], B = D.PERS[b.pers]; return A.likes.indexOf(b.pers) >= 0 || B.likes.indexOf(a.pers) >= 0; };
function growBonds(G, out, won) {
  var alive = out.lines.filter(function (l) { return l.status !== 'kia'; }).map(function (l) { return Game.byId(G, l.id); }).filter(Boolean);
  G.bonds = G.bonds || {};
  for (var i = 0; i < alive.length; i++) for (var j = i + 1; j < alive.length; j++) {
    var a = alive[i], b = alive[j], key = Sim.bondKey(a.id, b.id), was = Sim.bondState(G.bonds, a.id, b.id);
    var n = Game.clash(a, b) ? (won ? 0 : -2) : (won ? 1 : 0) + (Game.likes(a, b) ? 1 : 0) + (won ? 0 : 1);
    if (Game.clash(a, b) && !won && (D.PERS[a.pers].fx.friendly || D.PERS[b.pers].fx.friendly)) n = -1;
    if (n > 0 && (Sim.build(a).friendly || Sim.build(b).friendly)) n *= 2;
    if (Game.clash(a, b) && won) n = (a.id + b.id + G.day) % 3 === 0 ? -1 : 1;
    G.bonds[key] = Math.max(-8, Math.min(20, (G.bonds[key] || 0) + n));
    var now = Sim.bondState(G.bonds, a.id, b.id);
    if (now !== was && now) out.notes.push(a.name + ' and ' + b.name + ' are now ' + { friend: 'friends', comrade: 'comrades', rival: 'rivals' }[now] + '.');
  }
  /* the dead: friends grieve, and the bond goes with them */
  out.lines.forEach(function (l) {
    if (l.status !== 'kia') return;
    G.roster.forEach(function (t) {
      var st = Sim.bondState(G.bonds, t.id, l.id);
      if (st === 'friend' || st === 'comrade') { t.grief = D.BOND.grief + 1; out.notes.push(t.name + ' is grieving for ' + l.name + ': Nerve down 2 for ' + D.BOND.grief + ' days.'); }
    });
    Object.keys(G.bonds).forEach(function (k) { var p = k.split('-'); if (+p[0] === l.id || +p[1] === l.id) delete G.bonds[k]; });
  });
}

Game.newGame = function (seed) {
  var G = {
    v: 1, seed: (seed >>> 0) || 1, rc: 0, day: 1, rq: D.START_RQ, threat: 0, nextId: 1,
    roster: [], pool: [], ups: {}, cup: {}, fevo: {}, gearShelf: [], unlocked: { lance: 1, strafe: 1, reinforce: 1 }, slots: ['lance', 'strafe', 'reinforce'],
    done: {}, weather: {}, world: 0, won: false, memorial: [],
    fails: {}, last: {}, augStock: {}, diff: 'normal', bonds: {}, streak: 0, offV: 2,
    logs: {}, adapt: {}, wv: 3,      /* recovered zone logs, what each faction has adapted to, the ten-world campaign */
    fob: {}, good: {},      /* forward operating bases by world, goodwill with each world's people */
    stats: { drops: 0, wins: 0, kills: 0, kia: 0 }
  };
  D.START_ROSTER.forEach(function (cls) { G.roster.push(Game.newTrooper(G, cls, 1)); });
  Game.rollWeather(G);
  Game.rollPool(G);
  return G;
};

Game.rollWeather = function (G) {
  D.WORLDS.forEach(function (w) {
    w.zones.forEach(function (z) { G.weather[z.id] = pick(G, D.ENVS[z.env].weather); });
  });
};

Game.rollPool = function (G) {
  var classes = D.CLASS_ORDER.filter(function (k) { return !D.CLASSES[k].need || G.ups[D.CLASSES[k].need]; });
  var lvl = Game.recruitLevel(G);
  G.pool = [];
  for (var i = 0; i < 3 + (Game.fevo(G, 'bunks') >= 1 ? D.FIT_NUM.pool : 0); i++) {      /* Second deck */
    var cls = pick(G, classes);
    if (cls === 'walker' && grand(G) < 0.5) cls = pick(G, classes);
    var t = Game.newTrooper(G, cls, lvl);
    t.price = Math.round(D.CLASSES[cls].cost * (1 + 0.3 * (lvl - 1)));
    G.pool.push(t);
  }
  /* a world whose people trust the company's base there: one of them volunteers each day, for less */
  var vw = Game.volunteerWorld(G);
  if (vw >= 0) {
    var vc = pick(G, classes.filter(function (k) { return k !== 'walker'; })), vt = Game.newTrooper(G, vc, lvl);
    vt.price = Math.round(D.CLASSES[vc].cost * (1 + 0.3 * (lvl - 1)) * D.FOB.volunteer);
    vt.local = D.WORLDS[vw].name;
    G.pool.push(vt);
  }
};

Game.podCap = function (G) { return 4 + (G.ups.pod5 ? 1 : 0) + (G.ups.pod6 ? 1 : 0); };      /* seats in one pod */
Game.pods = function (G) { return 1 + Game.upLvl(G, 'podbay'); };
Game.resCap = function (G) { return 2 + Game.upLvl(G, 'reserve3'); };
Game.slotCap = function (G) { return 3 + Game.upLvl(G, 'slot4'); };
Game.rosterCap = function (G) { return Game.ROSTER_CAP + T.bunks * D.upEff(Game.upLvl(G, 'bunks')); };
Game.upLvl = function (G, id) { return (G.ups && G.ups[id]) || 0; };
Game.upMax = function (id) { var u = D.UPGRADES[id]; return u.max === undefined ? 1 : u.max; };
Game.upCost = function (G, id) { var u = D.UPGRADES[id]; return Math.round(u.cost * Math.pow(u.grow || 1, Game.upLvl(G, id))); };
/* the two evolutions that change how a fitting works (D.FIT_EVO): one with no top level reaches them at level 5 and 10,
   one with a top level is evolved after it, for the top level's price and then half again */
Game.fevo = function (G, id) { var mx = Game.upMax(id), l = Game.upLvl(G, id); return !D.FIT_EVO[id] ? 0 : !mx ? Math.min(2, Math.floor(l / 5)) : Math.min(2, (G.fevo && G.fevo[id]) || 0); };
Game.fevoMap = function (G) { var o = {}; D.UPGRADE_ORDER.forEach(function (id) { var n = Game.fevo(G, id); if (n) o[id] = n; }); return o; };
Game.fevoCost = function (G, id) { var u = D.UPGRADES[id], mx = Game.upMax(id); return Math.round(u.cost * Math.pow(u.grow || 1, Math.max(0, mx - 1)) * D.FIT_NUM.evoCost[Math.min(1, Game.fevo(G, id))]); };
Game.fevoBuy = function (G, id) {
  var mx = Game.upMax(id), n;
  if (!D.FIT_EVO[id] || !D.UPGRADES[id]) return 'No such fitting';
  if (!mx) return 'It evolves at level 5 and level 10';
  if (Game.upLvl(G, id) < mx) return 'Fit it to the top level first';
  n = Game.fevo(G, id);
  if (n >= 2) return 'Fully evolved';
  var c = Game.fevoCost(G, id);
  if (G.rq < c) return 'Not enough requisition';
  G.fevo = G.fevo || {};
  G.rq -= c; G.fevo[id] = n + 1;
  return '';
};
/* the evolution name a fitting has reached, or '' */
Game.upEvo = function (G, id) { var u = D.UPGRADES[id], n = Math.floor(Game.upLvl(G, id) / 5); return u.evo && n ? (u.evo[n - 1] || u.evo[u.evo.length - 1] + ' ' + n) : ''; };
/* the troopers in the pods, as evenly as the seats allow over as few pods as they need: [first pod, second, ...], or null if they do not fit.
   The first pod is the one with the formation; mainCap may carry an extra seat from Fleet. */
Game.packPods = function (G, list, mainCap) {
  var cap = Game.podCap(G), n = Game.pods(G), seats = Game.seats(list), k, i, j;
  mainCap = mainCap || cap;
  if (!list.length) return [[]];
  for (k = 1; k <= n; k++) {
    if (mainCap + cap * (k - 1) < seats) continue;
    var packs = [], used = [], caps = [];
    for (i = 0; i < k; i++) { packs.push([]); used.push(0); caps.push(i ? cap : mainCap); }
    var order = list.map(function (t, q) { return { t: t, i: q, s: D.CLASSES[t.cls].slots }; }).sort(function (a, c) { return c.s - a.s || a.i - c.i; });
    var ok = order.every(function (o) {
      var best = -1;
      for (j = 0; j < k; j++) if (used[j] + o.s <= caps[j] && (best < 0 || caps[j] - used[j] > caps[best] - used[best])) best = j;
      if (best < 0) return false;
      packs[best].push(o); used[best] += o.s; return true;
    });
    if (ok) return packs.map(function (p) { return p.sort(function (a, c) { return a.i - c.i; }).map(function (o) { return o.t; }); });
  }
  return null;
};
Game.seats = function (list) { return list.reduce(function (n, t) { return n + D.CLASSES[t.cls].slots; }, 0); };
Game.byId = function (G, id) { for (var i = 0; i < G.roster.length; i++) if (G.roster[i].id === id) return G.roster[i]; return null; };

Game.zoneState = function (G, wi, zi) {
  var w = D.WORLDS[wi], z = w.zones[zi];
  if (G.done[z.id]) return 'done';
  if (wi > G.world) return 'locked';
  var n = w.zones.filter(function (q) { return G.done[q.id]; }).length;
  if (z.after && n < z.after) return 'locked';
  return 'open';
};
/* a zone already cleared on this tour can be dropped on again for experience: the troopers earn in full, the pay is
   T.replayPay of a first clear, and threat, the losing streak and the zones stay as they are */
Game.isReplay = function (G, z) { return !!(z && !G.skirmish && z.type !== 'endless' && G.done && G.done[z.id]); };
Game.replayPay = function (G, z) { return Math.round(Game.reward(G, z) * T.replayPay); };
Game.worldDone = function (G, wi) { var zs = D.WORLDS[wi].zones; return !!G.done[zs[zs.length - 1].id]; };
/* hostile ground: a zone not cleared on this tour, on a world not yet freed. Never an endless drop */
Game.hostileGround = function (G, z) {
  if (!z || G.skirmish || z.type === 'endless' || (G.done && G.done[z.id])) return false;
  var wi = Game.worldOf(z);
  return !(wi >= 0 && Game.worldDone(G, wi));
};
/* a drop into hostile ground launches from the company's base on that world instead of running the picket, unless the
   orbital run is set to be flown anyway (G.fobFly) */
Game.fromBase = function (G, z) { return Game.hostileGround(G, z) && !!Game.fobOf(G, Game.worldOf(z)) && !G.fobFly; };
/* the orbital run comes before a drop into hostile ground, unless a base launches it */
Game.orbitDue = function (G, z) { return Game.hostileGround(G, z) && !Game.fromBase(G, z); };
Game.clearedIn = function (G, wi) { return D.WORLDS[wi].zones.filter(function (q) { return G.done[q.id]; }).length; };

/* ---- forward operating bases (D.FOB) ----
   One base a world, kept from tour to tour. G.fob[wi] = { lvl, day, paid, aidDay }; G.good[wi] is goodwill, 0 to D.FOB.max,
   with the world's people (D.WORLDS locals), and it only moves where a base stands. */
Game.fobOf = function (G, wi) { var b = G && !G.skirmish && G.fob && G.fob[wi]; return b && b.lvl ? b : null; };
Game.fobLvl = function (G, wi) { var b = Game.fobOf(G, wi); return b ? b.lvl : 0; };
Game.fobInfo = function (G, wi) { var n = Game.fobLvl(G, wi); return n ? D.FOB.levels[n - 1] : null; };
Game.fobCount = function (G) { var n = 0; D.WORLDS.forEach(function (w, wi) { if (Game.fobOf(G, wi)) n++; }); return n; };
/* what the next level costs here, or null at the top: every other base standing raises it */
Game.fobCost = function (G, wi) {
  var n = Game.fobLvl(G, wi), nx = D.FOB.levels[n];
  return nx ? Math.round(nx.cost * (1 + D.FOB.grow * (Game.fobCount(G) - (n ? 1 : 0)))) : null;
};
/* why the base here cannot be built or raised now, or '' */
Game.fobWhy = function (G, wi) {
  var w = D.WORLDS[wi];
  if (!G || G.skirmish) return 'No bases in a skirmish';
  if (!w) return 'No such world';
  var has = !!Game.fobOf(G, wi);
  if (!has && wi > G.world) return 'Reach ' + w.name + ' first';
  if (!has && !Game.clearedIn(G, wi)) return 'Take a zone on ' + w.name + ' first';
  var c = Game.fobCost(G, wi);
  if (c === null) return 'The base on ' + w.name + ' is a ' + D.FOB.levels[D.FOB.levels.length - 1].name + ' already';
  if (G.rq < c) return 'Not enough requisition';
  return '';
};
/* build the base, or raise it a level */
Game.fobBuild = function (G, wi) {
  var e = Game.fobWhy(G, wi);
  if (e) return e;
  G.rq -= Game.fobCost(G, wi);
  G.fob = G.fob || {};
  var b = G.fob[wi] = G.fob[wi] || { lvl: 0, day: G.day, paid: 0 };
  if (!b.lvl) b.day = G.day;
  b.lvl++;
  if (Game.locals(wi)) { G.good = G.good || {}; G.good[wi] = G.good[wi] || 0; }
  return '';
};
/* the people of a world, or null where nobody is left */
Game.locals = function (wi) { return (D.WORLDS[wi] && D.WORLDS[wi].locals) || null; };
Game.goodOf = function (G, wi) { return Game.locals(wi) && G && G.good ? G.good[wi] || 0 : 0; };
/* 0 Wary, 1 Friendly, 2 Trusted, 3 Allied */
Game.goodTier = function (G, wi) { var g = Game.goodOf(G, wi), n = 0; D.FOB.tiers.forEach(function (q, i) { if (g >= q.at) n = i; }); return n; };
/* what a goodwill tier brings on world wi */
Game.goodPerk = function (wi, ti) {
  var w = D.WORLDS[wi], l = w.locals;
  return ti === 1 ? 'Trade: the base pays ' + Math.round(D.FOB.trade * 100) + '% more.' :
    ti === 2 ? 'Scouts: camps on ' + w.name + ' wake ' + D.FOB.wake + ' seconds later. Volunteers: one of ' + (l ? l.who : 'them') + ' joins the recruit pool each day at ' + Math.round(D.FOB.volunteer * 100) + '% of the price.' :
    ti === 3 ? 'Militia: ' + D.MILITIA_TEAM.length + ' of their fighters land with the squad on ' + w.name + ' and hold the landing zone for ' + D.FOB.militiaLife + ' seconds.' :
    'They keep their distance.';
};
/* goodwill moves only where a base stands; what changed, with the tier before and after, or null */
function goodMove(G, wi, n) {
  if (!n || !Game.locals(wi) || !Game.fobOf(G, wi)) return null;
  G.good = G.good || {};
  var was = G.good[wi] || 0, t0 = Game.goodTier(G, wi);
  G.good[wi] = clamp(was + n, 0, D.FOB.max);
  if (G.good[wi] === was) return null;
  return { wi: wi, name: D.WORLDS[wi].name, n: G.good[wi] - was, now: G.good[wi], tier: Game.goodTier(G, wi), was: t0 };
}
Game.goodMove = goodMove;
/* what a base pays a day: its level, and more where its people are Friendly or better */
Game.fobPay = function (G, wi) {
  var f = Game.fobInfo(G, wi);
  return f ? Math.round(f.rq * (Game.locals(wi) && Game.goodTier(G, wi) >= 1 ? 1 + D.FOB.trade : 1)) : 0;
};
Game.fobIncome = function (G) { var n = 0; D.WORLDS.forEach(function (w, wi) { n += Game.fobPay(G, wi); }); return n; };
/* each day every base pays, and wins a little goodwill where the world has people */
function fobDay(G) {
  if (!G || G.skirmish || !G.fob) return null;
  var r = { rq: 0, n: 0, ups: [] };
  D.WORLDS.forEach(function (w, wi) {
    var f = Game.fobInfo(G, wi);
    if (!f) return;
    var p = Game.fobPay(G, wi);
    r.rq += p; r.n++;
    G.fob[wi].paid = (G.fob[wi].paid || 0) + p;
    var m = goodMove(G, wi, f.good);
    if (m && m.tier > m.was) r.ups.push(m);
  });
  G.rq += r.rq;
  return r.n ? r : null;
}
/* Send aid: food, medicine and engineers for a world's people, once a day */
Game.fobAidWhy = function (G, wi) {
  var w = D.WORLDS[wi];
  if (!w || !G || G.skirmish) return 'No such world';
  if (!w.locals) return 'Nobody is left on ' + w.name + ' to help';
  if (!Game.fobOf(G, wi)) return 'Build a base on ' + w.name + ' first';
  if (G.fob[wi].aidDay === G.day) return 'Aid already went out today';
  if (Game.goodOf(G, wi) >= D.FOB.max) return 'They could not trust the company more';
  if (G.rq < D.FOB.aidCost) return 'Not enough requisition';
  return '';
};
Game.fobAid = function (G, wi) {
  var e = Game.fobAidWhy(G, wi);
  if (e) return e;
  G.rq -= D.FOB.aidCost;
  G.fob[wi].aidDay = G.day;
  goodMove(G, wi, D.FOB.aidGood);
  return '';
};
/* the first world whose people are Trusted or better: one of them volunteers each day */
Game.volunteerWorld = function (G) {
  if (!G || G.skirmish || !G.fob) return -1;
  for (var wi = 0; wi < D.WORLDS.length; wi++) if (Game.fobOf(G, wi) && Game.locals(wi) && Game.goodTier(G, wi) >= 2) return wi;
  return -1;
};
/* what a base on the drop's world brings to the drop: command points, the gun team, scouts and the militia */
Game.fobSpec = function (G, z) {
  if (!G || G.skirmish || !z) return null;
  var wi = Game.worldOf(z);
  if (wi < 0 && z.wi >= 0) wi = z.wi;
  var f = Game.fobInfo(G, wi);
  if (!f) return null;
  var ti = Game.locals(wi) ? Game.goodTier(G, wi) : -1;
  return { wi: wi, world: D.WORLDS[wi].name, base: f.name, lvl: Game.fobLvl(G, wi), cp: f.cp, gun: f.gun ? 1 : 0, wake: ti >= 2 ? D.FOB.wake : 0, militia: ti >= 3 ? 1 : 0, launch: Game.fromBase(G, z) };
};

Game.spec = function (G, z, faction, squad, reserves, supports, aid, wings) {
  var a = {};
  (aid || []).slice(0, Game.aidPicks(G, z)).forEach(function (k) { if (D.AID[k]) a[k] = 1; });
  return {
    seed: ((G.seed * 31) ^ (G.day * 977) ^ hash(z.id)) >>> 0,
    env: z.env, weather: G.weather[z.id], faction: faction, type: z.type, tier: Game.tier(G, z), threat: G.threat,
    squad: squad, reserves: reserves, supports: supports, ups: G.ups, aid: a, diff: G.diff || 'normal', bonds: G.bonds || {}, boon: G.boon || {},
    wings: wings || [], cup: G.cup || {}, fevo: Game.fevoMap(G), prio: (G.prio || []).filter(function (id) { return (supports || []).indexOf(id) >= 0; }),
    rqMul: G.skirmish ? 0 : (D.DIFF[G.diff] || D.DIFF.normal).rq,
    evo: Game.evoOf(z), adapt: Game.adaptOf(G, faction), fob: Game.fobSpec(G, z)
  };
};

/* how fast hostiles change in this zone's world: faster on the outer worlds, near the Rift */
Game.evoOf = function (z) {
  var wi = Game.worldOf(z);
  if (wi < 0 && z.wi >= 0) wi = z.wi;
  return wi >= 0 ? D.WORLDS[wi].evo || 1 : 1;
};

/* ---- the enemy adapts: each faction remembers what has been hurting it ---- */
/* the damage type a faction has adapted to, once one type is half or more of what hurt it lately */
Game.adaptOf = function (G, fk) {
  var m = G && !G.skirmish && G.adapt && G.adapt[fk], best = null, bv = 0;
  if (!m) return null;
  for (var k in m) if (m[k] > bv) { bv = m[k]; best = k; }
  return best && bv >= T.adaptAt ? { t: best, cut: T.adaptCut, share: bv } : null;
};
/* each drop moves the faction's memory halfway toward what hurt it this time; a drop with little fighting teaches nothing */
function adaptFeed(G, fk, dmgT) {
  if (!dmgT || !D.FACTIONS[fk] || G.skirmish) return null;
  var tot = 0, k, seen = {};
  for (k in dmgT) tot += dmgT[k];
  if (tot < T.adaptMin) return null;
  G.adapt = G.adapt || {};
  var was = Game.adaptOf(G, fk), m = G.adapt[fk] = G.adapt[fk] || {};
  for (k in m) seen[k] = 1;
  for (k in dmgT) seen[k] = 1;
  for (k in seen) {
    var v = (m[k] || 0) * (1 - T.adaptRate) + (dmgT[k] || 0) / tot * T.adaptRate;
    if (v < 0.01) delete m[k]; else m[k] = Math.round(v * 1000) / 1000;
  }
  return { was: was, now: Game.adaptOf(G, fk) };
}
Game.adaptFeed = adaptFeed;

/* ---- officers and augments ---- */
/* NCO ranks come from level. A commission is separate (t.off: 1 Second Lieutenant up to 6 Colonel) and only changes the
   rank shown and the augment slots, never the level. */
Game.isOfficer = function (t) { return (t.off || 0) > 0; };
Game.augSlots = function (t) { return D.augSlots(t.lvl, t.off); };
/* the next commission step, whether or not this trooper may take it yet */
Game.nextOff = function (t) { return D.OFFICER[(t.off || 0) + 1] || null; };
Game.rankOf = function (t) { var o = D.OFFICER[t.off || 0]; return o ? o.abbr : D.RANKS[Math.min(t.lvl, D.RANKS.length) - 1]; };
Game.rankName = function (t) { var o = D.OFFICER[t.off || 0]; return o ? o.name : D.RANK_NAME[Math.min(t.lvl, D.RANK_NAME.length) - 1]; };
/* what the next step up the officer track costs this trooper, or null when there is none */
Game.commissionCost = function (t) { var o = Game.nextOff(t); return !o || t.lvl < o.lvl ? null : t.xp >= o.free ? 0 : o.cost; };
Game.fit = function (G, id, aug) {
  var t = Game.byId(G, id), a = D.AUGMENTS[aug];
  if (!t || !a) return 'No such augment';
  t.aug = t.aug || [];
  if (t.aug.indexOf(aug) >= 0) return 'Already fitted';
  if (t.aug.length >= Game.augSlots(t)) return 'No free augment slot';
  G.augStock = G.augStock || {};
  if (G.augStock[aug] > 0) G.augStock[aug]--;
  else { if (G.rq < a.cost) return 'Not enough requisition'; G.rq -= a.cost; }
  t.aug.push(aug);
  return '';
};
/* a removed augment goes back on the shelf and can be fitted to anyone for free */
Game.unfit = function (G, id, aug) {
  var t = Game.byId(G, id), i = t && t.aug ? t.aug.indexOf(aug) : -1;
  if (i < 0) return 'Not fitted';
  t.aug.splice(i, 1);
  G.augStock = G.augStock || {};
  G.augStock[aug] = (G.augStock[aug] || 0) + 1;
  return '';
};
function shelve(G, t) { (t.aug || []).slice().forEach(function (a) { Game.unfit(G, t.id, a); }); shelveGear(G, t); }
/* ---- gear: a weapon, armor and kit item on every trooper, bought at level 1 and upgraded with no top ---- */
Game.gearOf = function (t) { t.gear = t.gear || {}; return t.gear; };
Game.gearUpCost = function (it) { return Math.round(D.GEAR_COST.up * Math.pow(D.GEAR_COST.grow, (it.l || 1) - 1)); };
/* the evolution an item has reached, or '' */
Game.gearEvo = function (it) { var g = D.GEAR[it.k], n = Math.floor((it.l || 1) / 5); return n ? g.evo[Math.min(n, 2) - 1][0] + (n > 2 ? ' x' + (n - 1) : '') : ''; };
/* what an item does at its level, in words */
Game.gearNow = function (it) {
  var g = D.GEAR[it.k], l = it.l || 1, out = [];
  if (g.sh) out.push('a shield of ' + Math.round((g.sh.base + g.sh.per * (l - 1)) * 100) + '% of health, back ' + g.sh.wait + ' s after the last hit');
  for (var f in g.lv) {
    var v = g.lv[f];
    out.push(v < 0 ? Math.round((1 - Math.max(D.GEAR_FLOOR[f] || 0.4, Math.pow(1 + v, l))) * 100) + '% less ' + D.GEAR_WORD[f] : '+' + Math.round(v * l * 100) + '% ' + D.GEAR_WORD[f]);
  }
  return out.join(', ');
};
function toShelf(G, it) { G.gearShelf = G.gearShelf || []; G.gearShelf.push({ k: it.k, l: it.l || 1 }); }
function shelveGear(G, t) {
  var n = 0;
  D.GEAR_SLOT_ORDER.forEach(function (s) { if (t.gear && t.gear[s]) { toShelf(G, t.gear[s]); t.gear[s] = null; n++; } });
  return n;
}
Game.gearBuy = function (G, id, k) {
  var t = Game.byId(G, id), g = D.GEAR[k];
  if (!t || !g) return 'Gone';
  if (G.rq < D.GEAR_COST.buy) return 'Not enough requisition';
  var gs = Game.gearOf(t);
  G.rq -= D.GEAR_COST.buy;
  if (gs[g.slot]) toShelf(G, gs[g.slot]);
  gs[g.slot] = { k: k, l: 1 };
  return '';
};
Game.gearUp = function (G, id, slot) {
  var t = Game.byId(G, id), it = t && Game.gearOf(t)[slot];
  if (!it) return 'Nothing in that slot';
  var c = Game.gearUpCost(it);
  if (G.rq < c) return 'Not enough requisition';
  G.rq -= c; it.l = (it.l || 1) + 1;
  return '';
};
Game.gearOff = function (G, id, slot) {
  var t = Game.byId(G, id), gs = t && Game.gearOf(t);
  if (!gs || !gs[slot]) return 'Nothing in that slot';
  toShelf(G, gs[slot]); gs[slot] = null;
  return '';
};
Game.gearFit = function (G, id, i) {
  var t = Game.byId(G, id), it = (G.gearShelf || [])[i];
  if (!t || !it || !D.GEAR[it.k]) return 'Gone';
  var slot = D.GEAR[it.k].slot, gs = Game.gearOf(t);
  G.gearShelf.splice(i, 1);
  if (gs[slot]) toShelf(G, gs[slot]);
  gs[slot] = it;
  return '';
};
Game.commission = function (G, id) {
  var t = Game.byId(G, id);
  if (!t) return 'Gone';
  var o = Game.nextOff(t);
  if (!o) return 'Already a ' + D.OFFICER[t.off].name;
  if (t.lvl < o.lvl) return t.off ? o.name + ' needs level ' + o.lvl : 'Only a Sergeant or above can be commissioned';
  var cost = Game.commissionCost(t);
  if (G.rq < cost) return 'Not enough requisition';
  G.rq -= cost; t.off = (t.off || 0) + 1;      /* level and experience are untouched */
  return '';
};

/* ---- difficulty, threat and Fleet aid ---- */
Game.setDiff = function (G, k) { if (D.DIFF[k]) G.diff = k; };
Game.calm = function (G) {
  if (G.threat <= 0) return 'Threat is already at zero';
  if (G.rq < T.calmCost) return 'Not enough requisition';
  G.rq -= T.calmCost; G.threat = Math.max(0, G.threat - T.calmBy);
  return '';
};
Game.failsAt = function (G, z) { return (G.fails && G.fails[z.id]) || 0; };
/* how many Fleet aid picks a drop on this zone gets: one after a failed drop there, two after three */
Game.aidPicks = function (G, z) { var n = Game.failsAt(G, z); return G.skirmish ? 0 : n >= 3 ? 2 : n >= 1 ? 1 : 0; };

/* onDrop: who was on the drop that ended the day; everyone else fit aboard trains. Returns what training did. */
function passDay(G, skipIds, onDrop, sink) {
  var trained = train(G, onDrop);
  G.day++;
  var fd = fobDay(G);      /* the bases pay, and their worlds' people warm to them */
  if (sink && fd) sink.fob = fd;
  G.roster.forEach(function (t) { if (t.out > 0 && !(skipIds && skipIds[t.id])) t.out--; if (t.grief > 0) t.grief--; });
  Game.rollWeather(G);
  Game.rollPool(G);
  Game.rollEvent(G);
  return trained;
}

/* ---- losing streaks ---- */
/* lost drops in a row, and whether that is enough for the enemy to ease off and Fleet to step in */
Game.easing = function (G) { return (G.streak || 0) >= T.easeAt; };
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function addThreat(G, n) { G.threat = clamp(G.threat + n, 0, T.threatMax); }
/* the level Fleet sends people at: what the zone asks for, and better the longer the streak runs */
Game.draftLevel = function (G, tier) { return needLevel(tier) + clamp((G.streak || 0) - T.easeAt, 0, T.draftMax); };
/* on a streak with no room for help: the class the company has too many of, or null */
Game.crowded = function (G) {
  if (!Game.easing(G) || G.roster.length < Game.rosterCap(G)) return null;
  var n = {}, best = null;
  G.roster.forEach(function (t) { n[t.cls] = (n[t.cls] || 0) + 1; });
  Object.keys(n).forEach(function (k) { if (!best || n[k] > n[best]) best = k; });
  return { cls: best, n: n[best], missing: ['medic', 'heavy', 'sniper', 'vanguard'].filter(function (k) { return !n[k]; }) };
};
/* who Fleet sends: whatever the company is missing most */
function draft(G, lvl) {
  var want = ['medic', 'heavy', 'rifle', 'sniper', 'vanguard', 'flamer', 'scout', 'grenadier', 'engineer'];
  function have(k) { return G.roster.filter(function (t) { return t.cls === k && t.out <= 0; }).length; }
  var cls = want.slice().sort(function (a, b) { return have(a) - have(b) || want.indexOf(a) - want.indexOf(b); })[0];
  return Game.newTrooper(G, cls, lvl);
}

/* on a streak, a day spent waiting for the wounded costs nothing */
Game.freeWait = function (G) { return Game.easing(G) && G.roster.some(function (t) { return t.out > 0; }); };
Game.wait = function (G) {
  var free = Game.freeWait(G), sink = {}, trained = passDay(G, null, null, sink);
  if (!free) addThreat(G, 1);
  var r = { trained: trained, fob: sink.fob || null, hired: Game.autoHire(G), equipped: Game.autoEquip(G) };
  r.auto = Game.autoLevel(G); r.promoted = Game.autoPromote(G); r.augmented = Game.autoAugment(G); r.bought = Game.autoPurchase(G); r.upgraded = Game.autoUpgrade(G);
  return r;
};

/* the record keeping a campaign carries; older saves gain it empty */
Game.recs = function (G) {
  if (!G.rec) G.rec = {};
  if (!G.kb) G.kb = {};
  if (!G.callKills) G.callKills = {};
  if (!G.log) G.log = [];
  return G;
};
/* a hostile type is faction:key */
Game.typeName = function (kk) { var p = String(kk).split(':'), f = D.FACTIONS[p[0]], u = f && f.units[p[1]]; return u ? u.name : p[1] || kk; };
Game.typeFaction = function (kk) { var f = D.FACTIONS[String(kk).split(':')[0]]; return f ? f.name : ''; };
Game.callName = function (id) { return id === 'pod' ? 'Landing pods' : id === 'hull' ? 'Hull gun' : id === 'fob' ? 'Base gun team' : id === 'militia' ? 'Local militia' : D.SUPPORT[id] ? D.SUPPORT[id].name : id; };
function sumOf(o) { var n = 0; for (var k in o) n += o[k] || 0; return n; }
/* every trooper serving and every one who fell, with what they have done */
Game.scoreboard = function (G) {
  function row(t, id, fallen) {
    return { id: id, name: t.name, cls: t.cls, rank: Game.rankOf(t), fallen: fallen, drops: t.drops || 0, kills: t.kills || 0, bossKills: t.bossKills || 0,
      dealt: Math.round(t.dealt || 0), healed: Math.round(t.healed || 0), revives: t.revives || 0, honors: t.honors || 0, bestK: t.bestK || 0, kb: t.kb || {} };
  }
  var rows = G.roster.map(function (t) { return row(t, String(t.id), false); });
  (G.memorial || []).forEach(function (m, i) { rows.push(row(m, 'm' + i, true)); });
  return rows;
};
/* a broken company record goes in out.records; the first one of a kind is set without a fuss */
function setRec(G, out, key, v, who, cls, z, day) {
  if (!(v > 0)) return;
  var r = G.rec[key], low = D.RECORDS[key].low;
  if (r && (low ? v >= r.v : v <= r.v)) return;
  if (r) out.records.push({ key: key, v: v, was: r.v, who: who || '' });
  G.rec[key] = { v: v, who: who || '', cls: cls || '', zone: z.name, day: day };
}
/* the records as a spreadsheet file: troopers with kills by hostile type, company records, kills by type, call-ins, the mission log */
Game.recordsCsv = function (G) {
  Game.recs(G);
  function q(v) { v = String(v === undefined || v === null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function line(a) { return a.map(q).join(',') + '\r\n'; }
  var rows = Game.scoreboard(G).sort(function (a, c) { return c.kills - a.kills; });
  var types = Object.keys(G.kb).sort(function (a, c) { return G.kb[c] - G.kb[a]; });
  rows.forEach(function (r) { Object.keys(r.kb).forEach(function (k) { if (types.indexOf(k) < 0) types.push(k); }); });
  var s = line(['Steelfall records', G.label || 'Campaign', 'Day ' + G.day]) + '\r\n';
  s += line(['Trooper', 'Rank', 'Class', 'Status', 'Drops', 'Kills', 'Boss kills', 'Damage', 'Healed', 'Revives', 'Mission honors', 'Best drop kills', 'Kills before records were kept']
    .concat(types.map(function (k) { return Game.typeName(k) + ' (' + Game.typeFaction(k) + ')'; })));
  rows.forEach(function (r) {
    s += line([r.name, r.rank, D.CLASSES[r.cls].name, r.fallen ? 'Fallen' : 'Serving', r.drops, r.kills, r.bossKills, r.dealt, r.healed, r.revives, r.honors, r.bestK, Math.max(0, r.kills - sumOf(r.kb))]
      .concat(types.map(function (k) { return r.kb[k] || 0; })));
  });
  s += '\r\n' + line(['Record', 'Best', 'By', 'Where', 'Day']);
  D.RECORD_ORDER.forEach(function (k) { var r = G.rec[k]; s += line([D.RECORDS[k].name, r ? r.v : '', r ? r.who : '', r ? r.zone : '', r ? r.day : '']); });
  s += '\r\n' + line(['Hostile', 'Faction', 'Destroyed by the company']);
  types.forEach(function (k) { s += line([Game.typeName(k), Game.typeFaction(k), G.kb[k] || 0]); });
  s += '\r\n' + line(['Call-in', 'Kills']);
  Object.keys(G.callKills).sort(function (a, c) { return G.callKills[c] - G.callKills[a]; }).forEach(function (k) { s += line([Game.callName(k), G.callKills[k]]); });
  s += '\r\n' + line(['Day', 'Zone', 'Result', 'Hostiles destroyed', 'Seconds', 'Waves', 'RQ', 'Mission honors']);
  G.log.slice().reverse().forEach(function (e) { s += line([e.day, e.zone, e.result, e.kills, e.time, e.waves || '', e.rq, e.mvp]); });
  return s;
};

/* fold a finished battle back into the campaign */
Game.finish = function (G, z, b) {
  var rep = Sim.report(b), won = b.result === 'won', endless = z.type === 'endless', replay = Game.isReplay(G, z), day0 = G.day;
  Game.recs(G);
  var fobHeal = !G.skirmish && !!(Game.fobInfo(G, Game.worldOf(z)) || {}).heal;      /* a Firebase or Stronghold's field hospital */
  var out = { medsUsed: b.stats.meds || 0, droneFetch: b.stats.droneFetch || 0, result: b.result, lines: [], rq: 0, bonus: 0, zone: z.name, kills: b.kills, time: Math.round(b.t), newWorld: null, campaignWon: false, replacements: 0, sent: [], back: [], threat: 0, streak: 0, notes: [], say: [], replay: replay, grown: b.grown || 0, groundClear: b.groundClear || 0, rolls: (b.rolls || []).slice(), megas: b.megaUp || 0, megaKills: b.megaKills || 0, megaDown: (b.megaDown || []).slice(), orbit: b.orbit ? { k: b.orbit.k, name: b.orbit.name, hull: b.orbit.hull, capital: !!b.orbit.capital, capName: b.orbit.capName || '' } : null };
  var base = won ? T.kiaWin : (b.result === 'extracted' || endless ? T.kiaExtract : T.kiaLose);
  var fresh = {}, anyDown = false;
  var mentors = rep.map(function (r) { return Game.byId(G, r.id); }).filter(function (t) { return t && t.feats.indexOf('mentor') >= 0; });
  rep.forEach(function (r) {
    var t = Game.byId(G, r.id);
    if (!t) return;
    t.drops++; t.kills += r.kills;
    /* lifetime record keeping: damage, bosses, kills by hostile type, the best single drop */
    t.dealt = (t.dealt || 0) + (r.dealt || 0); t.bossKills = (t.bossKills || 0) + (r.bossKills || 0);
    if (!t.kb) t.kb = {};
    for (var kk in r.kb || {}) t.kb[kk] = (t.kb[kk] || 0) + r.kb[kk];
    if (r.kills > (t.bestK || 0)) t.bestK = r.kills;
    t.healed = (t.healed || 0) + r.healed; t.revives = (t.revives || 0) + (r.revived || 0);
    t.meds = Math.min(T.medCarry, r.meds || 0);      /* the medipacks not used come home; a fallen trooper dropped theirs */
    /* healing pays toward promotion the way kills do, so a Medic keeps pace with the fighters */
    var healXp = Math.min(T.xpHealCap, Math.floor(r.healed * T.xpHeal)) + (r.revived || 0) * T.xpRevive;
    var bd = Sim.build(t), mul = bd.xp * (mentors.some(function (m) { return m !== t; }) ? 1.1 : 1);
    var xp = Math.round((T.xpDeploy + Math.min(T.xpKillCap * (endless ? 4 : 1 + (b.grown || 0)), r.kills * T.xpKill) + healXp + (won ? T.xpWin + T.growXp * (b.groundClear || 0) + T.megaXp * (b.megaKills || 0) : 0) + (endless ? T.xpWave * (b.survived || 0) : 0)) * mul);
    var line = { id: t.id, name: t.name, cls: t.cls, kills: r.kills, dealt: r.dealt, healed: r.healed, revived: r.revived || 0, svcAdd: r.svcAdd || 0, healXp: healXp, xpMul: mul, xp: xp, lvlUp: false, lvls: 0, status: 'ok', days: 0, lvl: t.lvl, flvl: r.flvl || 0 };
    if (r.downed) {
      anyDown = true;
      var p = base * D.upMul.medbay(Game.upLvl(G, 'medbay')) * (Game.fevo(G, 'medbay') >= 2 ? D.FIT_NUM.live : 1) * (b.medic ? 0.5 : 1) * (D.TRAITS[t.trait] && D.TRAITS[t.trait].lucky ? 0.5 : 1) * bd.live;
      if (b.aid && b.aid.medevac) p = 0;
      if (r.evac) p = 0;      /* taken aboard by a shuttle or a teleport beam: in the trauma bay at once */
      if (grand(G) < p) line.status = 'kia';
      else {
        line.status = 'wounded';
        line.days = r.evac ? 1 : Math.max(1, 1 + Math.floor(grand(G) * 2) + (won ? 0 : 1) - (G.ups.medbay ? 1 : 0) - (Game.fevo(G, 'medbay') >= 1 ? 1 : 0) - (fobHeal ? 1 : 0));      /* Field surgery, a base's field hospital */
        if (r.evac) line.evac = true;
        t.out = line.days; fresh[t.id] = 1;
      }
    }
    if (line.status !== 'kia') {
      var wasFree = Game.commissionCost(t) === 0, s0 = Game.augSlots(t);
      t.xp += xp;
      while (t.lvl < D.LVL_MAX && t.xp >= T.xpLvl[t.lvl]) { t.lvl++; line.lvls++; line.lvlUp = t.lvl <= D.RANKS.length ? true : line.lvlUp; }
      line.lvl = t.lvl;
      /* experience earns the next commission step for free; it waits in the Barracks, so an NCO can keep climbing instead */
      if (!wasFree && Game.commissionCost(t) === 0) line.free = Game.nextOff(t).name;
      if (Game.augSlots(t) > s0) line.slots = Game.augSlots(t);
    }
    line.off = t.off || 0;
    out.lines.push(line);
  });
  growBonds(G, out, won);
  /* one or two of the living have something to say */
  var live = out.lines.filter(function (l) { return l.status !== 'kia'; });
  for (var si = 0; si < Math.min(2, live.length); si++) {
    var sl = live.splice((hash(z.id + G.day + si)) % live.length, 1)[0], sp = Game.byId(G, sl.id);
    out.say.push({ name: sl.name, cls: sl.cls, text: D.PERS[sp.pers].lines[won ? 'win' : 'loss'] });
  }
  out.lines.forEach(function (l) {
    if (l.status !== 'kia') return;
    var t = Game.byId(G, l.id);
    var gb = shelveGear(G, t);
    if (gb) out.gearBack = (out.gearBack || 0) + gb;
    if (t.aug && t.aug.length) { out.recovered = (out.recovered || 0) + t.aug.length; shelve(G, t); }
    G.memorial.push({ name: t.name, cls: t.cls, lvl: t.lvl, off: t.off || 0, day: G.day, zone: z.name, kills: t.kills, healed: t.healed || 0,
      drops: t.drops || 0, dealt: Math.round(t.dealt || 0), revives: t.revives || 0, honors: t.honors || 0, bossKills: t.bossKills || 0, bestK: t.bestK || 0, kb: t.kb || {} });
    G.roster = G.roster.filter(function (q) { return q.id !== l.id; });
    G.stats.kia++;
  });
  G.stats.drops++; G.stats.kills += b.kills;
  /* the company's tallies and records */
  for (var tk in b.kb || {}) G.kb[tk] = (G.kb[tk] || 0) + b.kb[tk];
  for (var ck in b.callKills || {}) G.callKills[ck] = (G.callKills[ck] || 0) + b.callKills[ck];
  G.stats.evac = (G.stats.evac || 0) + (b.stats.evac || 0);
  out.records = [];
  setRec(G, out, 'drop', b.kills, '', '', z, day0);
  ['kills', 'dealt', 'healed'].forEach(function (k) {
    var top = null;
    out.lines.forEach(function (l) { if (l[k] > 0 && (!top || l[k] > top[k])) top = l; });
    if (top) setRec(G, out, k, top[k], top.name, top.cls, z, day0);
  });
  if (endless) setRec(G, out, 'waves', b.survived || 0, '', '', z, day0);
  else if (won) setRec(G, out, 'fast', Math.round(b.t), '', '', z, day0);
  /* each world keeps its own count for the day it is freed */
  var zw = Game.worldOf(z);
  if (zw >= 0 && !G.skirmish) {
    G.wlog = G.wlog || {};
    var wl = G.wlog[zw] = G.wlog[zw] || { drops: 0, wins: 0, kills: 0, kia: 0, day: G.day };
    wl.drops++; wl.kills += b.kills; if (won) wl.wins++;
    out.lines.forEach(function (l) { if (l.status === 'kia') wl.kia++; });
  }
  out.hue = zw >= 0 ? D.WORLDS[zw].hue : z.wi >= 0 ? D.WORLDS[z.wi].hue : 30;
  /* a zone won recovers its log; every drop teaches the enemy what hurt it */
  out.evolved = (b.stats && b.stats.evo) || 0;
  delete G.opened;
  if (!G.skirmish) {
    G.logs = G.logs || {};
    if (won && z.log && !G.logs[z.id]) { G.logs[z.id] = 1; out.log = { zone: z.name, text: z.log }; }
    var ad = adaptFeed(G, b.faction, b.stats && b.stats.dmgT);
    if (ad && ad.now && (!ad.was || ad.was.t !== ad.now.t)) out.adapt = { f: b.faction, t: ad.now.t, cut: ad.now.cut };
    else if (ad && ad.was && !ad.now) out.adaptGone = { f: b.faction, t: ad.was.t };
  }
  /* mission honors for the best drop of a won zone */
  var mv = won ? Sim.mvp(b) : null;
  if (mv) {
    out.mvp = { id: mv.tr.id, name: mv.name, cls: mv.cls, kills: mv.kills, healed: Math.round(mv.healed || 0) };
    out.lines.forEach(function (l) { if (l.id === mv.tr.id) l.mvp = true; });
    var mt = Game.byId(G, mv.tr.id);
    if (mt && !G.skirmish) mt.honors = (mt.honors || 0) + 1;
  }
  if (endless) endlessPay(G, z, b, out, won, anyDown);
  else if (won) {
    G.stats.wins++;
    out.rq = replay ? Game.replayPay(G, z) : Game.reward(G, z);
    if (!anyDown) { out.bonus = Math.round(out.rq * 0.15); }
    if (b.fieldClear) out.clearRq = Math.round(out.rq * T.clearPay);
    if (b.groundClear) out.groundRq = Math.round(out.rq * T.growPay * b.groundClear);      /* new ground taken */
    if (b.megaKills) out.megaRq = Math.round(out.rq * T.megaPay * b.megaKills);      /* Megas brought down */
    if (b.orbit && b.orbit.capital) out.orbitRq = Math.round(out.rq * ((D.ORBIT && D.ORBIT.capPay) || 0.15));      /* the capital ship destroyed in orbit */
    G.rq += out.rq + out.bonus + (out.clearRq || 0) + (out.groundRq || 0) + (out.megaRq || 0) + (out.orbitRq || 0);
    if (!replay) G.streak = 0;
    var first = !G.done[z.id];
    G.done[z.id] = true;
    if (G.last) delete G.last[z.id];
    if (z.type === 'boss' && !replay) {
      G.threat = Math.max(0, G.threat - 2);
      var wi = D.WORLDS.findIndex(function (w) { return w.zones.some(function (q) { return q.id === z.id; }); });
      if (first && !G.skirmish) out.liberated = liberate(G, wi);
      if (wi === D.WORLDS.length - 1) { G.won = true; out.campaignWon = true; out.tour = Game.tourOf(G); logTour(G); if (out.liberated) out.sector = sectorRoll(G); }
      else if (wi + 1 > G.world) { G.world = wi + 1; out.newWorld = D.WORLDS[wi + 1].name; }
    }
  } else if (!replay) {
    /* pulling out before anyone is hurt is not a beating: it adds threat and leaves the streak where it was */
    var beaten = b.result !== 'extracted' || anyDown, was = G.threat;
    if (beaten) G.streak = (G.streak || 0) + 1;
    addThreat(G, beaten && Game.easing(G) ? -T.easeBy : 1);
    out.threat = G.threat - was; out.threatNow = G.threat;
    /* remember the failure: it opens Fleet aid for this zone and feeds the advice on how to win it */
    G.fails = G.fails || {}; G.last = G.last || {};
    G.fails[z.id] = (G.fails[z.id] || 0) + 1;
    G.last[z.id] = Sim.summary(b);
    out.streak = G.streak;
    out.fails = G.fails[z.id];
  }
  /* the world's people see how the company does on their ground: only where a base stands */
  if (zw >= 0 && !G.skirmish) {
    var gm = goodMove(G, zw, won ? D.FOB.win + (out.liberated ? D.FOB.freed : 0) : b.result === 'extracted' && !anyDown ? 0 : -D.FOB.loss);
    if (gm) out.good = gm;
  }
  if (b.fob) out.fobUsed = { base: b.fob.base, world: b.fob.world, launch: !!b.fob.launch, militia: !!b.fob.militia, gun: !!b.fob.gun };
  delete G.boon;                      /* an edge from the ship lasts one drop */
  var onDrop = {};
  rep.forEach(function (r) { onDrop[r.id] = 1; });
  out.trained = passDay(G, fresh, onDrop, out);
  var fit = G.roster.filter(function (t) { return t.out <= 0; }).length;
  var help = !won && Game.easing(G);
  while (G.roster.length < 4 || fit < (help ? Game.podCap(G) : 3)) {
    if (G.roster.length >= Game.rosterCap(G)) {
      var bed = G.roster.filter(function (t) { return t.out > 0; }).sort(function (x, y) { return x.out - y.out || y.lvl - x.lvl || x.id - y.id; })[0];
      if (!bed) break;
      bed.out = 0; out.back.push(bed.name); fit++;
      continue;
    }
    var nt = help ? draft(G, Game.draftLevel(G, Game.tier(G, z))) : Game.newTrooper(G, 'rifle', Game.tourOf(G) > 1 ? Game.recruitLevel(G) : 1);
    G.roster.push(nt); out.sent.push(nt.name + ' (' + D.CLASSES[nt.cls].name + ', level ' + nt.lvl + ')');
    out.replacements++; fit++;
  }
  out.hired = Game.autoHire(G);
  out.equipped = Game.autoEquip(G);
  out.auto = Game.autoLevel(G);
  out.promoted = Game.autoPromote(G);
  out.augmented = Game.autoAugment(G);
  out.bought = Game.autoPurchase(G);
  out.upgraded = Game.autoUpgrade(G);
  /* the mission log keeps every drop's debrief, the last T.logMax of them */
  var cl = {};
  for (var lk in b.callKills || {}) cl[lk] = b.callKills[lk];
  G.log.push({ day: day0, zone: z.name, type: z.type, result: b.result, kills: b.kills, time: Math.round(b.t), waves: endless ? b.survived || 0 : 0,
    rq: (out.rq || 0) + (out.bonus || 0) + (out.clearRq || 0) + (out.groundRq || 0) + (out.megaRq || 0) + (out.orbitRq || 0), orbit: b.orbit ? b.orbit.name : '', mvp: out.mvp ? out.mvp.name : '', replay: !!replay, calls: cl,
    lines: out.lines.map(function (l) { return { n: l.name, c: l.cls, k: l.kills, d: l.dealt, h: l.healed, s: l.status, e: l.evac ? 1 : 0, x: l.status === 'kia' ? 0 : l.xp || 0 }; }) });
  if (G.log.length > T.logMax) G.log.splice(0, G.log.length - T.logMax);
  out.logged = true;
  return out;
};

/* an endless drop pays by the wave and leaves the campaign where it was: no threat, no streak, no zone cleared */
function endlessPay(G, z, b, out, won, anyDown) {
  var waves = b.survived || 0;
  out.endless = true; out.waves = waves;
  out.rq = b.waveRq || 0;            /* banked in the field as each wave was beaten, at its tier; kept even if the squad is overrun */
  if (won && !anyDown) out.bonus = Math.round(out.rq * 0.15);
  G.rq += out.rq + out.bonus;
  if (won) G.stats.wins++;
  var E = G.endless = G.endless || { best: {}, runs: 0 };
  E.runs++;
  if (waves > (E.best[z.id] || 0)) { E.best[z.id] = waves; out.best = true; }
}

/* the endless drop of a world: its first zone's ground and today's weather there, starting at that zone's tier */
Game.endlessZone = function (G, wi) {
  var w = D.WORLDS[wi], z0 = w.zones[0], z = { id: 'endless-' + w.id, name: 'Endless waves on ' + w.name, env: z0.env, type: 'endless', tier: z0.tier, wi: wi };
  G.weather[z.id] = G.weather[z0.id] || D.ENVS[z0.env].weather[0];
  return z;
};
Game.endlessBest = function (G, z) { return (G.endless && G.endless.best && G.endless.best[z.id]) || 0; };

Game.recruit = function (G, i) {
  var t = G.pool[i];
  if (!t) return 'Gone';
  if (G.roster.length >= Game.rosterCap(G)) return 'Barracks full';
  if (G.rq < t.price) return 'Not enough requisition';
  G.rq -= t.price;
  G.pool.splice(i, 1);
  delete t.price;
  G.roster.push(t);
  Game.autoLevel(G, t.id);
  return '';
};

Game.dismiss = function (G, id) {
  if (G.roster.length <= 4) return 'You need at least 4 troopers';
  var gone = Game.byId(G, id);
  if (gone) shelve(G, gone);
  G.roster = G.roster.filter(function (t) { return t.id !== id; });
  return '';
};

Game.buy = function (G, id) {
  var u = D.UPGRADES[id];
  if (!u) return 'No such fitting';
  var l = Game.upLvl(G, id), mx = Game.upMax(id);
  if (mx && l >= mx) return mx > 1 ? 'Fully fitted' : 'Already fitted';
  if (u.need && !G.ups[u.need]) return 'Needs ' + D.UPGRADES[u.need].name;
  var c = Game.upCost(G, id);
  if (G.rq < c) return 'Not enough requisition';
  G.rq -= c; G.ups[id] = l + 1;
  if (id === 'walker') Game.rollPool(G);
  return '';
};

/* call-in upgrades: a level, its price, the evolutions reached */
Game.cupLvl = function (G, id) { return (G.cup && G.cup[id]) || 0; };
Game.cupCost = function (G, id) { var s = D.SUPPORT[id]; return Math.round((D.CUP.base + D.CUP.perCp * s.cp) * Math.pow(D.CUP.grow, Game.cupLvl(G, id))); };
Game.cupEvos = function (l) { return D.CUP.evo.filter(function (e) { return l >= e; }).length; };
Game.cupBuy = function (G, id) {
  var s = D.SUPPORT[id];
  if (!s) return 'No such call-in';
  if (!G.unlocked[id]) return 'Clear it for use first';
  var c = Game.cupCost(G, id);
  if (G.rq < c) return 'Not enough requisition';
  G.cup = G.cup || {};
  G.rq -= c; G.cup[id] = Game.cupLvl(G, id) + 1;
  return '';
};
Game.unlock = function (G, id) {
  var s = D.SUPPORT[id];
  if (!s || G.unlocked[id]) return 'Already cleared';
  if (G.rq < s.cost) return 'Not enough requisition';
  G.rq -= s.cost; G.unlocked[id] = 1;
  if (G.slots.length < Game.slotCap(G)) G.slots.push(id);
  return '';
};

/* ---- camp events ---- */
function eventRng(G, tag) { return Sim.mkRng(hash([G.seed, G.day, tag].join('|'))); }
function fitNow(G) { return G.roster.filter(function (t) { return t.out <= 0; }); }
/* who a scene could be about today, or null */
function castFor(G, need, rng) {
  var fit = fitNow(G), i, j, pairs = [];
  function one(list) { return list.length ? list[Math.floor(rng() * list.length)] : null; }
  function other(a) { return one(fit.filter(function (t) { return t.id !== a.id; })); }
  function duo(test) {
    for (i = 0; i < fit.length; i++) for (j = i + 1; j < fit.length; j++) if (test(fit[i], fit[j])) pairs.push([fit[i], fit[j]]);
    var p = one(pairs);
    return p ? { a: p[0].id, b: p[1].id } : null;
  }
  function solo(list) { var a = one(list), b = a && other(a); return a && b ? { a: a.id, b: b.id } : null; }
  if (need.indexOf('pers:') === 0) return solo(fit.filter(function (t) { return t.pers === need.slice(5); }));
  switch (need) {
    case 'clash': return duo(Game.clash);
    case 'friends': return duo(function (a, b) { var s = Sim.bondState(G.bonds, a.id, b.id); return s === 'friend' || s === 'comrade'; });
    case 'rivals': return duo(function (a, b) { return Sim.bondState(G.bonds, a.id, b.id) === 'rival'; });
    case 'grief': return solo(fit.filter(function (t) { return t.grief > 0; }));
    case 'officer': return solo(fit.filter(Game.isOfficer));
    case 'wounded': return solo(G.roster.filter(function (t) { return t.out > 0; }));
    case 'threat': return G.threat >= 2 ? solo(fit) : null;
    default: return solo(fit);
  }
}
/* the troopers of a scene, or null when it no longer makes sense */
Game.eventCast = function (G, ev) {
  var a = ev && D.EVENTS[ev.k] && Game.byId(G, ev.a), b = a && Game.byId(G, ev.b);
  return a && b ? { a: a, b: b } : null;
};
Game.rollEvent = function (G) {
  G.event = null; G.eventDone = null;
  if (G.skirmish) return;
  var rng = eventRng(G, 'event'), seen = G.evSeen || [];
  if (rng() > D.EVENT_CHANCE || fitNow(G).length < 3) return;
  var list = [], total = 0;
  D.EVENT_LIST.forEach(function (k) {
    if (seen.indexOf(k) >= 0) return;
    var c = castFor(G, D.EVENTS[k].need, rng);
    if (!c) return;
    var n = D.EVENTS[k].need, w = n === 'any' ? 1 : n.indexOf('pers:') === 0 ? 1.4 : 2.6;      /* what is going on between them comes first */
    list.push({ k: k, c: c, w: w }); total += w;
  });
  if (!list.length) return;
  var r = rng() * total, e = list[list.length - 1];
  for (var i = 0; i < list.length; i++) { r -= list[i].w; if (r <= 0) { e = list[i]; break; } }
  G.event = { k: e.k, a: e.c.a, b: e.c.b, day: G.day };
  G.evSeen = seen.concat(e.k).slice(-10);
};
/* the chance, and why */
Game.odds = function (t, ck) {
  var v = t.attr[ck.attr] - (ck.attr === 'nrv' && t.grief > 0 ? 2 : 0), p = 0.5 + 0.08 * (v - ck.diff), why = [D.ATTR[ck.attr].name + ' ' + v];
  if ((ck.plus || []).indexOf(t.pers) >= 0) { p += 0.15; why.push(D.PERS[t.pers].name + ' +15%'); }
  if ((ck.minus || []).indexOf(t.pers) >= 0) { p -= 0.15; why.push(D.PERS[t.pers].name + ' -15%'); }
  return { p: Math.max(0.05, Math.min(0.95, p)), why: why.join(', ') };
};
function fill(s, G, cast, w) {
  return s.replace(/\{(a|b|who)\}/g, function (m, k) { var t = k === 'who' ? w : cast[k]; return t ? nameOf(t) : 'someone'; });
}
function nameOf(t) { return Game.rankOf(t) + ' ' + t.name; }      /* the whole name: two troopers can share a last one */
Game.nameOf = nameOf;
/* who can be sent: not the one the scene is about, and not either side of a quarrel */
function sendable(G, ev, cast) {
  var need = D.EVENTS[ev.k].need, all = need === 'any' || need === 'threat', pair = need === 'clash' || need === 'rivals';
  return fitNow(G).filter(function (t) { return all || (t.id !== cast.a.id && !(pair && t.id === cast.b.id)); });
}
/* an outcome in words, for the choice and for the result */
Game.fxText = function (G, fx, cast, w) {
  var out = [], role = { a: cast.a, b: cast.b, who: w };
  function nm(k) { return role[k] ? nameOf(role[k]) : 'whoever goes'; }
  if (fx.rq) out.push((fx.rq > 0 ? '+' : '') + fx.rq + ' RQ');
  if (fx.threat) out.push('threat ' + (fx.threat > 0 ? '+' : '') + fx.threat);
  Object.keys(fx.xp || {}).forEach(function (k) { out.push(nm(k) + ' +' + fx.xp[k] + ' XP'); });
  if (fx.xpAll) out.push('everyone +' + fx.xpAll + ' XP');
  if (fx.bond) out.push(nm('a') + ' and ' + nm('b') + (fx.bond > 0 ? ' grow closer' : ' fall out') + ' (' + (fx.bond > 0 ? '+' : '') + fx.bond + ')');
  if (fx.bondWho) out.push(nm('who') + ' and ' + nm('a') + (fx.bondWho > 0 ? ' grow closer' : ' fall out') + ' (' + (fx.bondWho > 0 ? '+' : '') + fx.bondWho + ')');
  if (fx.bondAll) out.push(nm('a') + ' grows closer to everyone (+' + fx.bondAll + ')');
  Object.keys(fx.out || {}).forEach(function (k) { out.push(nm(k) + ' out ' + fx.out[k] + ' day' + (fx.out[k] > 1 ? 's' : '')); });
  if (fx.calm) out.push(fx.calm === 'all' ? 'nobody is grieving' : nm(fx.calm) + (role[fx.calm] && role[fx.calm].grief > 0 ? ' stops grieving' : ' is settled'));
  if (fx.heal) out.push(fx.heal === 'all' ? 'the wounded heal a day' : nm(fx.heal) + ' is fit again');
  Object.keys(fx.attr || {}).forEach(function (k) { out.push(nm(k) + ' +' + fx.attr[k] + ' ' + (role[k] ? D.ATTR[D.CLASS_ATTR[role[k].cls].main].name : 'main attribute') + ' for good'); });
  if (fx.aug) out.push('a random augment for the shelf');
  if (fx.boon) out.push('next drop: ' + Game.boonText(fx.boon));
  return out.length ? out.join('; ') : 'nothing changes';
};
Game.boonText = function (bn) {
  var o = [];
  if (bn.hp) o.push((bn.hp > 1 ? '+' : '') + Math.round((bn.hp - 1) * 100) + '% health');
  if (bn.dmg) o.push((bn.dmg > 1 ? '+' : '') + Math.round((bn.dmg - 1) * 100) + '% damage');
  if (bn.cp) o.push((bn.cp > 0 ? '+' : '') + bn.cp + ' command point' + (Math.abs(bn.cp) > 1 ? 's' : ''));
  if (bn.nerve) o.push('Nerve ' + (bn.nerve > 0 ? '+' : '') + bn.nerve);
  if (bn.path) o.push('camps notice the squad 15% later');
  return o.join(', ');
};
/* the scene as it stands: every choice with its odds, who could be sent, and both outcomes */
Game.eventView = function (G) {
  var cast = Game.eventCast(G, G.event);
  if (!cast) return null;
  var E = D.EVENTS[G.event.k];
  return { name: E.name, text: fill(E.text, G, cast), cast: cast, choices: E.choices.map(function (c, i) {
    var o = { i: i, label: fill(c.label, G, cast), cost: c.cost || 0, poor: (c.cost || 0) > G.rq };
    if (c.sure) { o.sure = Game.fxText(G, c.sure.fx, cast); return o; }
    var ck = c.check, pool = ck.who === 'any' ? sendable(G, G.event, cast) : [cast[ck.who]];
    o.attr = D.ATTR[ck.attr].name; o.pick = ck.who === 'any';
    o.who = pool.map(function (t) { var q = Game.odds(t, ck); return { t: t, p: q.p, why: q.why }; }).sort(function (x, y) { return y.p - x.p || x.t.id - y.t.id; }).slice(0, 5);
    o.good = c.good; o.bad = c.bad;
    return o;
  }) };
};
/* experience outside a drop */
Game.gainXp = function (t, n) { t.xp += n; var up = 0; while (t.lvl < D.LVL_MAX && t.xp >= T.xpLvl[t.lvl]) { t.lvl++; up++; } return up; };
function shiftBond(G, x, y, n, lines) {
  if (!x || !y || x.id === y.id) return;
  var k = Sim.bondKey(x.id, y.id), was = Sim.bondState(G.bonds, x.id, y.id);
  G.bonds[k] = Math.max(-8, Math.min(20, (G.bonds[k] || 0) + n));
  var now = Sim.bondState(G.bonds, x.id, y.id);
  if (now && now !== was) lines.push(nameOf(x) + ' and ' + nameOf(y) + ' are now ' + { friend: 'friends', comrade: 'comrades', rival: 'rivals' }[now] + '.');
}
function applyFx(G, fx, cast, w, rng) {
  var role = { a: cast.a, b: cast.b, who: w }, lines = [Game.fxText(G, fx, cast, w)];
  G.bonds = G.bonds || {};
  if (fx.rq) G.rq = Math.max(0, G.rq + fx.rq);
  if (fx.threat) addThreat(G, fx.threat);
  function xp(t, n) { if (t && Game.gainXp(t, n)) lines.push(nameOf(t) + ' reaches level ' + t.lvl + '.'); }
  Object.keys(fx.xp || {}).forEach(function (k) { xp(role[k], fx.xp[k]); });
  if (fx.xpAll) G.roster.forEach(function (t) { xp(t, fx.xpAll); });
  if (fx.bond) shiftBond(G, cast.a, cast.b, fx.bond, lines);
  if (fx.bondWho) shiftBond(G, w, cast.a, fx.bondWho, lines);
  if (fx.bondAll) G.roster.forEach(function (t) { shiftBond(G, t, cast.a, fx.bondAll, lines); });
  Object.keys(fx.out || {}).forEach(function (k) {
    var t = role[k];
    if (!t) return;
    /* never leaves the company too short to drop */
    if (t.out <= 0 && fitNow(G).length <= 4) { lines[0] = lines[0].replace(nameOf(t) + ' out ' + fx.out[k] + ' day', nameOf(t) + ' shrugs it off, the company is too short'); return; }
    t.out += fx.out[k];
  });
  if (fx.calm === 'all') G.roster.forEach(function (t) { t.grief = 0; }); else if (fx.calm && role[fx.calm]) role[fx.calm].grief = 0;
  if (fx.heal === 'all') G.roster.forEach(function (t) { if (t.out > 0) t.out--; }); else if (fx.heal && role[fx.heal]) role[fx.heal].out = 0;
  Object.keys(fx.attr || {}).forEach(function (k) {
    var t = role[k], m = t && D.CLASS_ATTR[t.cls].main;
    if (!t) return;
    if (t.attr[m] >= D.ATTR_MAX) m = 'grt';
    if (t.attr[m] < D.ATTR_MAX) { t.attr[m] += fx.attr[k]; t.gift = t.gift || {}; t.gift[m] = (t.gift[m] || 0) + fx.attr[k]; }
  });
  if (fx.aug) { var au = D.AUGMENT_ORDER[Math.floor(rng() * D.AUGMENT_ORDER.length)]; G.augStock = G.augStock || {}; G.augStock[au] = (G.augStock[au] || 0) + 1; lines.push(D.AUGMENTS[au].name + ' is on the shelf.'); }
  if (fx.boon) {
    var bn = G.boon = G.boon || {}, q = fx.boon;
    if (q.hp) bn.hp = (bn.hp || 1) * q.hp;
    if (q.dmg) bn.dmg = (bn.dmg || 1) * q.dmg;
    if (q.cp) bn.cp = (bn.cp || 0) + q.cp;
    if (q.nerve) bn.nerve = (bn.nerve || 0) + q.nerve;
    if (q.path) bn.path = 1;
  }
  return lines;
}
Game.decide = function (G, i, whoId) {
  var cast = Game.eventCast(G, G.event);
  if (!cast) return 'Nothing is happening';
  var E = D.EVENTS[G.event.k], c = E.choices[i], w = null, res = null, good = true, p = 1;
  if (!c) return 'No such choice';
  if ((c.cost || 0) > G.rq) return 'Not enough requisition';
  if (c.check) {
    w = c.check.who === 'any' ? Game.byId(G, whoId) : cast[c.check.who];
    if (!w || (c.check.who === 'any' && sendable(G, G.event, cast).indexOf(w) < 0)) return 'Choose who to send';
    p = Game.odds(w, c.check).p;
  }
  G.rq -= c.cost || 0;
  var rng = eventRng(G, [G.event.k, i, w ? w.id : 0].join(','));
  if (c.sure) res = c.sure; else { good = rng() < p; res = good ? c.good : c.bad; }
  var said = fill(res.say, G, cast, w), lines = applyFx(G, res.fx, cast, w, rng);
  Game.autoLevel(G).forEach(function (a) { lines.push('Auto level up for ' + a.name + ': ' + a.text); });
  G.eventDone = { name: E.name, text: said, lines: lines, good: good, sure: !!c.sure, choice: fill(c.label, G, cast), who: w ? nameOf(w) : '', p: p, cost: c.cost || 0 };
  G.event = null;
  return '';
};

/* ---- matchup hints: why a trooper suits, or does not suit, one zone on one day ---- */
Game.hints = function (t, z, wxKey, fk) {
  var wx = D.WEATHER[wxKey], env = D.ENVS[z.env], tr = D.TRAITS[t.trait] || {}, good = [], bad = [];
  var m = Sim.mods(z.env, wxKey, tr.ignore), mb = Sim.mods(z.env, wxKey, []), fire = wx.fire || 1;
  if (tr.vs === fk) good.push(tr.name);
  if (tr.ignore && (m.range > mb.range + 0.01 || m.spd > mb.spd + 0.01 || m.acc > mb.acc + 0.01 || m.rate > mb.rate + 0.01 || (wx.dot && tr.ignore.indexOf(wxKey) >= 0))) good.push(tr.name);
  switch (t.cls) {
    case 'flamer':
      if (fk === 'brood') good.push('Burns swarms'); if (fk === 'bloom') good.push('Burns the growth'); if (fire > 1) good.push('Fire burns hotter');
      if (fire < 1) bad.push('Weather damps fire'); if (fk === 'veiled') bad.push('Shields shrug off fire'); if (fk === 'choir') bad.push('Armor shrugs off fire'); if (fk === 'ashen') bad.push('The Legion walks through fire'); if (wx.flame) bad.push('Gale cuts flame range');
      break;
    case 'sniper':
      if (m.range < 0.8) bad.push('Sight lines cut'); else if (m.range >= 1.1) good.push('Long sight lines');
      if (fk === 'severed' || fk === 'choir' || fk === 'ashen') good.push('Priority targets here'); if (fk === 'brood' || fk === 'bloom') bad.push('Too many small targets');
      break;
    case 'engineer': if (fk === 'veiled') good.push('Strips shields'); if (fk === 'choir') good.push('Fries machines'); if ((z.type === 'hold' || z.type === 'endless')) good.push('Sentries hold ground'); break;
    case 'heavy': if (fk === 'choir' || fk === 'ashen') good.push('Armor piercing'); if ((z.type === 'hold' || z.type === 'endless')) good.push('Holds a line'); break;
    case 'vanguard': if (fk === 'brood' || fk === 'bloom') good.push('Holds the swarm'); if (fk === 'choir' || fk === 'severed') bad.push('Shot before closing'); break;
    case 'grenadier': if (z.type === 'demolish') good.push('Cracks structures'); if (fk === 'choir' || fk === 'ashen') good.push('Explosives beat armor'); if (wx.lobScatter) bad.push('Shells wander in a gale'); break;
    case 'scout': if (wx.range && wx.range < 1) good.push('Halves the range penalty'); if (wx.scatter || wx.orbScatter) good.push('Steadies call-ins'); if (z.type === 'boss') good.push('Marks the target'); break;
    case 'medic': if (env.hazard === 'toxic' || wx.dot) good.push('Halves toxic and acid'); if ((z.type === 'hold' || z.type === 'endless') || z.type === 'boss') good.push('Long fight'); break;
    case 'rifle': if (fk === 'choir' || fk === 'ashen') bad.push('Weak against armor'); break;
    case 'walker': if (z.type === 'boss' || fk === 'choir') good.push('Heavy firepower'); break;
    case 'psychic': if (fk === 'veiled') good.push('Rips shields'); if (fk === 'brood' || fk === 'bloom') good.push('Stuns the swarm'); if (fk === 'severed' || fk === 'choir' || fk === 'ashen') good.push('Turns their elites'); break;
    case 'rigger': if ((z.type === 'hold' || z.type === 'endless')) good.push('Drones hold ground'); if (fk === 'brood' || fk === 'bloom') good.push('Drones draw the bites'); if (fk === 'veiled') bad.push('Light rounds on shields'); break;
    case 'jumper': if (fk === 'severed' || fk === 'choir' || fk === 'ashen') good.push('Reaches the gunners'); if (z.type === 'demolish') good.push('Jumps the defenders'); if (fk === 'brood' || fk === 'bloom') bad.push('Lands in the swarm'); break;
  }
  return { good: good, bad: bad };
};

/* ---- ways to win: read the zone, the company and the last failed drop there, and return real options ---- */
/* what answers the kind of hostile that hurt the squad most */
var COUNTER = {
  melee:     { cls: ['flamer', 'vanguard', 'grenadier', 'psychic'], sup: ['napalm', 'strafe', 'barrage', 'spectre'], why: 'It closes and bites. Fire and area damage thin it before it arrives, and a Vanguard holds what is left.' },
  bomber:    { cls: ['sniper', 'heavy', 'rifle'], sup: ['strafe', 'gunship'], why: 'It runs in and bursts. Shoot it at range and it dies harmlessly.' },
  burrow:    { cls: ['vanguard', 'flamer', 'medic'], sup: ['sentry', 'supply'], why: 'It comes up under the back line. A Vanguard and a Medic keep the squad standing.' },
  ranged:    { cls: ['sniper', 'heavy', 'grenadier', 'jumper'], sup: ['strafe', 'barrage', 'gunship', 'spectre'], why: 'It trades fire from range. Out-range it or flatten it from the air.' },
  sniper:    { cls: ['sniper', 'scout'], sup: ['strafe', 'lance'], why: 'It out-ranges the squad. A Marksman shoots snipers first, and a strafing run reaches them at once.' },
  artillery: { cls: ['sniper', 'scout', 'jumper'], sup: ['lance', 'strafe', 'barrage'], why: 'It shells from far outside your reach. Kill it from orbit, or with a Marksman, before the squad walks in.' },
  healer:    { cls: ['sniper'], sup: ['strafe', 'lance'], why: 'It keeps the others alive. A Marksman shoots healers first.' },
  blink:     { cls: ['engineer', 'vanguard', 'heavy'], sup: ['ion', 'sentry'], why: 'It teleports past the front line. Sentries and an Ion Pulse catch it.' },
  boss:      { cls: ['scout', 'heavy', 'sniper', 'medic'], sup: ['lance', 'ion', 'supply'], why: 'One huge target. A Scout marks it for 35% more damage, an Orbital Lance takes a real bite out of it, and a Medic keeps the squad in the fight.' },
  struct:    { cls: ['grenadier', 'engineer'], sup: ['lance', 'barrage'], why: 'It keeps making more. Explosives and an Orbital Lance wreck structures.' }
};
var FAC_PLAN = {
  brood:   { ai: 'melee', aug: ['gravity', 'aegis', 'nanite'] },
  severed: { ai: 'ranged', aug: ['aegis', 'oracle', 'plating'] },
  choir:   { ai: 'ranged', aug: ['arc', 'plating', 'oracle'] },
  veiled:  { ai: 'blink', aug: ['arc', 'rally', 'aegis'] },
  bloom:   { ai: 'melee', aug: ['gravity', 'aegis', 'nanite'] },
  ashen:   { ai: 'melee', aug: ['aegis', 'plating', 'rally'] }
};
var FIT_ORDER = ['pod5', 'plate1', 'arm1', 'uplink', 'pod6', 'primed', 'medbay', 'plate2', 'arm2', 'reserve3', 'slot4', 'shock', 'target'];
function pct(f) { return Math.round(f * 100) + '%'; }
/* past tier 11, which only a later tour reaches, one level more for every 3 tiers */
function needLevel(tier) { return tier <= 2 ? 1 : tier <= 5 ? 2 : tier <= 8 ? 3 : tier <= 11 ? 4 : Math.min(D.LVL_MAX, 4 + Math.ceil((tier - 11) / 3)); }
function who(t) { return Game.rankOf(t) + ' ' + t.name + ' (' + D.CLASSES[t.cls].name + ')'; }

Game.advise = function (G, z, fk) {
  var wxKey = G.weather[z.id], wx = D.WEATHER[wxKey], rec = (G.last && G.last[z.id]) || null, plan = FAC_PLAN[fk];
  var fails = Game.failsAt(G, z), facts = [], opts = [], camp = !G.skirmish;
  var fit = G.roster.filter(function (t) { return t.out <= 0; });
  var sent = rec ? rec.squad.map(function (id) { return Game.byId(G, id); }).filter(Boolean) : [];
  function add(k, title, text, act, arg, label, off) { opts.push({ k: k, title: title, text: text, act: camp ? act || null : null, arg: arg, label: label || '', off: !!off }); }
  function score(t) { var h = Game.hints(t, z, wxKey, fk); return { t: t, h: h, s: h.good.length - h.bad.length * 1.3 + t.lvl * 0.3 }; }

  /* what happened last time */
  if (rec) {
    var left = rec.left + ' hostile' + (rec.left === 1 ? '' : 's') + ' left';
    if (rec.timeout) facts.push('The last drop ran out the clock with ' + left + '. The squad needs more damage, not more staying power.');
    else if (rec.result === 'extracted') facts.push('You pulled the squad out after ' + rec.t + ' seconds with ' + left + '.');
    else facts.push('The squad went down after ' + rec.t + ' seconds with ' + left + (rec.bossHp >= 0 ? ' and the marked target at ' + pct(rec.bossHp) + ' health' : '') + '.');
    if (rec.top.length) facts.push('Most of the damage came from: ' + rec.top.map(function (q) { return q.name + ' (' + pct(q.share) + ')'; }).join(', ') + '.');
    if (rec.ff > 0.12) facts.push(pct(rec.ff) + ' of the damage your squad took came from your own strikes.');
    if (!rec.calls) facts.push('No call-in was used.');
    else if (rec.cpEnd >= 4) facts.push('The ship still held ' + Math.floor(rec.cpEnd) + ' unspent command points at the end.');
    if (rec.lzCamps >= 2) facts.push('The pod landed within reach of ' + rec.lzCamps + ' camps, so they woke together.');
  }

  /* 1. free help */
  var picks = Game.aidPicks(G, z);
  if (picks) add('aid', 'Take Fleet aid', 'Fleet has seen the losses here and offers ' + (picks > 1 ? 'two free picks' : 'one free pick') + ' for the next drop on this zone: ' +
    D.AID_ORDER.map(function (k) { return D.AID[k].name; }).join(', ') + '. Choose on the briefing screen.', 'retry', null, 'Plan the drop');

  var beds = G.roster.length - fit.length, crowd = camp ? Game.crowded(G) : null;
  if (crowd) add('room', 'Make room for help', 'The barracks is full at ' + G.roster.length + ', so Fleet cannot send anyone. ' + (crowd.n > 1 ? 'You have ' + crowd.n + ' of one class (' + D.CLASSES[crowd.cls].name + ')' : 'Every class is here once') +
    (crowd.missing.length ? ' and nobody who is a ' + crowd.missing.map(function (k) { return D.CLASSES[k].name; }).join(' or a ') : '') + '. Dismiss a few, and after a lost drop Fleet sends the classes you lack, better trained each time.', 'barracks', null, 'Open the Barracks');
  if (camp && Game.freeWait(G) && fit.length < Game.podCap(G) + Game.resCap(G)) add('rest', 'Wait for the wounded', (beds > 1 ? beds + ' troopers are' : 'One trooper is') + ' in bed. On a losing streak a day of waiting adds no threat, so drop with a full pod and full reserves.', 'wait', null, 'Wait a day');

  var ready = fit.filter(function (t) { return Game.waiting(t).any; });
  if (ready.length && camp) add('level up', 'Spend what they have earned', ready.slice(0, 3).map(who).join(', ') + (ready.length > 3 ? ' and ' + (ready.length - 3) + ' more' : '') + (ready.length > 1 ? ' have' : ' has') + ' attribute points or feats to choose.' + (Game.autoOn(G) ? '' : ' Auto level up, in the Barracks, would choose them for you.'), 'sheet', ready[0].id, 'Open the sheet');

  /* 2. answer what hurt most */
  var topAi = rec && rec.top.length ? rec.top[0].ai : (z.type === 'boss' ? 'boss' : z.type === 'demolish' ? 'struct' : plan.ai);
  var c = COUNTER[topAi] || COUNTER[plan.ai];
  var have = fit.filter(function (t) { return c.cls.indexOf(t.cls) >= 0; });
  var lead = rec && rec.top.length ? rec.top[0].name + ' hurt the squad most. ' : 'Expect this from ' + D.FACTIONS[fk].name + '. ';
  var notSent = have.filter(function (t) { return sent.indexOf(t) < 0; });
  if (rec && notSent.length) add('counter', 'Bring the right answer', lead + c.why + ' Left behind last time: ' + notSent.slice(0, 3).map(who).join(', ') + '.', 'retry', null, 'Plan the drop');
  else if (have.length) add('counter', 'Lean on the right troopers', lead + c.why + ' You have: ' + have.slice(0, 3).map(who).join(', ') + '.', 'retry', null, 'Plan the drop');
  else {
    var pi = -1;
    G.pool.forEach(function (t, i) { if (pi < 0 && c.cls.indexOf(t.cls) >= 0) pi = i; });
    if (pi >= 0) add('recruit', 'Requisition ' + D.CLASSES[G.pool[pi].cls].name + ' ' + G.pool[pi].name, lead + c.why + ' Nobody in the company fills that role yet.', 'recruit', pi, 'Requisition, ' + G.pool[pi].price + ' RQ', G.rq < G.pool[pi].price || G.roster.length >= Game.ROSTER_CAP);
    else add('counter', 'Find the right answer', lead + c.why + ' Nobody in the company fills that role. Best classes: ' + c.cls.map(function (k) { return D.CLASSES[k].name; }).join(', ') + '. The requisition list changes every day.');
  }
  var loaded = c.sup.filter(function (id) { return G.slots.indexOf(id) >= 0; });
  var owned = c.sup.filter(function (id) { return G.unlocked[id] && G.slots.indexOf(id) < 0; });
  var locked = c.sup.filter(function (id) { return !G.unlocked[id]; });
  if (!loaded.length && owned.length) add('callin', 'Load ' + D.SUPPORT[owned[0]].name, D.SUPPORT[owned[0]].text + ' You own it but it is not in your call-in slots. Swap it in on the briefing screen.', 'retry', null, 'Plan the drop');
  else if (!loaded.length && locked.length) add('callin', 'Clear ' + D.SUPPORT[locked[0]].name + ' for use', D.SUPPORT[locked[0]].text, 'unlock', locked[0], 'Clear for use, ' + D.SUPPORT[locked[0]].cost + ' RQ', G.rq < D.SUPPORT[locked[0]].cost);

  /* 3. who went and who should have */
  var ranked = fit.map(score).sort(function (a, b) { return b.s - a.s || a.t.id - b.t.id; });
  var misfit = (rec ? sent.filter(function (t) { return t.out <= 0; }) : fit).map(score).filter(function (q) { return q.h.bad.length && !q.h.good.length; });
  var bench = ranked.filter(function (q) { return q.h.good.length && !q.h.bad.length && sent.indexOf(q.t) < 0; });
  if (misfit.length || (rec && bench.length)) {
    var txt = '';
    if (misfit.length) txt += 'Poor fit for this zone today: ' + misfit.slice(0, 3).map(function (q) { return who(q.t) + ', "' + q.h.bad[0] + '"'; }).join('; ') + '. ';
    if (bench.length) txt += 'Good fit' + (rec ? ' left on the ship' : '') + ': ' + bench.slice(0, 3).map(function (q) { return who(q.t) + ', "' + q.h.good[0] + '"'; }).join('; ') + '. ';
    add('squad', 'Change who rides the pod', txt + 'The briefing tags every trooper green or red, and Best guess fills the pod by those tags.', 'retry', null, 'Plan the drop');
  }
  var medSent = sent.some(function (t) { return t.cls === 'medic'; }), medFit = fit.filter(function (t) { return t.cls === 'medic'; });
  if (rec && !medSent && medFit.length) add('medic', 'Take a Medic', who(medFit[0]) + ' stayed on the ship. A Medic heals through the whole fight and halves the chance that a downed trooper dies.', 'retry', null, 'Plan the drop');
  else if (!medFit.length) {
    var mi = -1;
    G.pool.forEach(function (t, i) { if (mi < 0 && t.cls === 'medic') mi = i; });
    if (mi >= 0) add('medic', 'Requisition a Medic', 'No Medic is fit to drop. One is on the requisition list today.', 'recruit', mi, 'Requisition, ' + G.pool[mi].price + ' RQ', G.rq < G.pool[mi].price || G.roster.length >= Game.rosterCap(G));
  }

  /* posts and orders: who should stand where against what hurt most */
  var CLOSE = { melee: 1, bomber: 1, burrow: 1, blink: 1 };
  var shield = fit.filter(function (t) { return t.cls === 'vanguard' || t.cls === 'walker' || t.cls === 'heavy' || t.cls === 'flamer'; }).sort(function (a, b) { return D.ROW[a.cls] - D.ROW[b.cls] || b.lvl - a.lvl; });
  var soft = fit.filter(function (t) { return D.ROW[t.cls] === 2; }).sort(function (a, b) { return (b.cls === 'medic') - (a.cls === 'medic') || b.lvl - a.lvl; });
  if (shield.length && soft.length) {
    add('posts', 'Use posts and orders', (rec && !rec.orders ? 'Nobody was given a post or an order last time. ' : '') + (CLOSE[topAi] ?
      'Put ' + who(shield[0]) + ' on Screen to meet them early, and ' + (shield[1] ? who(shield[1]) + ' on Escort beside ' + who(soft[0]) : who(soft[0]) + ' on Hold well behind') + '.' :
      'Put ' + who(soft[0]) + ' on Hold behind cover at the back, ' + who(shield[0]) + ' on Push, and pull anyone being shelled to a new post.') + ' Set this on the landing screen or while paused.', 'retry', null, 'Plan the drop');
  }

  /* 4. how the drop was flown */
  if (rec && (!rec.calls || rec.cpEnd >= 4)) add('cp', 'Spend the command points', 'Command points do nothing in the bank. Open with an Orbital Lance on the biggest camp before the squad reaches it, or press A in the fight to hand fire control to the ship.');
  if (rec && rec.ff > 0.12) add('ff', 'Keep strikes off your own squad', 'Orbital and air strikes land 35% of their damage on your own troopers. Aim ahead of the squad, at camps it has not reached. Gunship Loiter and Ion Pulse never hurt your own.');
  if (rec && rec.lzCamps >= 2) add('lz', 'Land at the edge', 'Land beside one camp, not between several. On the landing screen, Suggest one picks a spot that wakes a single camp.');
  else if (rec && rec.lzCamps === 0 && z.type !== 'hold') add('lz', 'Land on a camp', 'The pod hits for ' + T.podDmg + ' in a ring. Dropped on the nearest camp, it can break that camp before the fight starts.');

  /* 5. the company itself */
  var zt = Game.tier(G, z), best = ranked.slice(0, Game.podCap(G)), avg = best.length ? best.reduce(function (n, q) { return n + q.t.lvl; }, 0) / best.length : 1, need = needLevel(zt);
  if (avg < need - 0.4 && !camp) add('level', 'Pick a lower tier', 'Your best squad averages level ' + avg.toFixed(1) + '. A tier ' + zt + ' fight is tuned for about level ' + need + '.');
  else if (avg < need - 0.4) {
    var easier = [];
    D.WORLDS.forEach(function (w, wi) { w.zones.forEach(function (q, zi) { if (q.id !== z.id && q.tier < z.tier && camp && Game.zoneState(G, wi, zi) === 'open') easier.push(q.name + ' (tier ' + Game.tier(G, q) + ')'); }); });
    add('level', 'Come back stronger', 'Your best squad averages level ' + avg.toFixed(1) + '. A tier ' + zt + ' zone is tuned for about level ' + need + '. ' +
      (easier.length ? 'Easier zones are open: ' + easier.join(', ') + '. Each win pays requisition and promotions.' : 'No easier zone is open, so take Fleet aid, a fitting or Recruit difficulty.'));
  }
  var open = G.roster.filter(function (t) { return (t.aug || []).length < Game.augSlots(t); }).sort(function (a, b) { return (b.off || 0) - (a.off || 0) || b.lvl - a.lvl || a.id - b.id; });
  /* the most senior NCO who holds no commission yet */
  var sgt = G.roster.filter(function (t) { return !t.off && t.lvl >= D.COMMISSION_LVL; }).sort(function (a, b) { return b.lvl - a.lvl || b.xp - a.xp || a.id - b.id; });
  var augName = plan.aug.map(function (k) { return D.AUGMENTS[k].name; }).join(', ');
  if (open.length) add('augment', 'Fit an augment', who(open[0]) + ' has a free augment slot. Against ' + D.FACTIONS[fk].name + ' the strongest are: ' + augName + '.', 'augs', open[0].id, 'Open the augment bay');
  else if (sgt.length) add('commission', 'Commission an officer', who(sgt[0]) + ' can be commissioned as a Second Lieutenant. Officers carry more augments: special powers such as ' + augName + '. The NCO ranks stay as they are for everyone else.', 'commission', sgt[0].id, 'Commission, ' + Game.commissionCost(sgt[0]) + ' RQ', G.rq < Game.commissionCost(sgt[0]));
  var fitId = null;
  FIT_ORDER.forEach(function (id) { var u = D.UPGRADES[id]; if (!fitId && !G.ups[id] && (!u.need || G.ups[u.need]) && G.rq >= u.cost) fitId = id; });
  if (fitId) add('fitting', 'Fit ' + D.UPGRADES[fitId].name, D.UPGRADES[fitId].text + ' You can afford it now.', 'buy', fitId, 'Fit, ' + D.UPGRADES[fitId].cost + ' RQ');
  var bw = Game.worldOf(z), ob = D.FOB.levels[0];
  if (camp && bw >= 0 && !Game.fobOf(G, bw) && !Game.fobWhy(G, bw))
    add('fob', 'Build a forward operating base', 'An ' + ob.name + ' on ' + D.WORLDS[bw].name + ' gives every drop here ' + ob.cp + ' more command points at the start, launches it from the ground with no orbital run, and pays ' + ob.rq + ' RQ a day.' + (D.WORLDS[bw].locals ? ' It also starts winning over ' + D.WORLDS[bw].locals.who + '.' : ''), 'fob', bw, 'Build, ' + Game.fobCost(G, bw) + ' RQ');

  /* 6. the conditions */
  var pm = Sim.mods(z.env, wxKey, []), air = G.slots.some(function (id) { return D.SUPPORT[id].cat === 'air'; });
  if (camp && ((wx.range || 1) < 0.85 || (wx.grounded && air) || wx.dot || (wx.spd || 1) < 0.8))
    add('weather', 'Wait out the weather', 'Today: ' + wx.name + '. ' + wx.text + (pm.range < 0.85 ? ' With the ground, your weapons reach ' + pct(pm.range) + ' of normal.' : '') + ' Weather changes every day' + (Game.freeWait(G) ? ', and on a losing streak waiting for the wounded adds no threat.' : G.threat >= T.threatMax ? '. Threat is already as high as it goes.' : ', but waiting adds 1 threat.'), 'wait', null, 'Wait a day');
  if (camp && G.threat >= 2) add('threat', 'Pull the threat down', 'Threat is ' + G.threat + '. Every point adds hostiles to every zone. A decoy raid cuts it by ' + T.calmBy + '.', 'calm', null, 'Decoy raid, ' + T.calmCost + ' RQ', G.rq < T.calmCost);
  if (camp && G.diff !== 'easy') add('diff', 'Stand down to Recruit difficulty', D.DIFF.easy.text + ' It applies to every zone and you can switch back at any time.', 'diff', 'easy', 'Switch to Recruit');

  return { fails: fails, facts: facts, options: opts };
};

/* ---- saves: four slots. Slot 1 keeps the key from before there were slots, so an older save is slot 1 ---- */
Game.slotKey = function (n) { n = n || 1; return n > 1 ? Game.KEY + '-' + n : Game.KEY; };
Game.save = function (G, store, n) { try { store.setItem(Game.slotKey(n), JSON.stringify(G)); return true; } catch (e) { return false; } };
Game.load = function (store, n) { try { return Game.parse(store.getItem(Game.slotKey(n))); } catch (e) { return null; } };
/* what a slot holds, for the title screen, without loading it; null for an empty or damaged slot */
Game.peek = function (store, n) {
  try {
    var G = JSON.parse(store.getItem(Game.slotKey(n)) || 'null');
    if (!G || G.v !== 1 || !G.roster || !G.roster.length || G.skirmish) return null;
    var w = D.WORLDS[Math.min(G.world || 0, D.WORLDS.length - 1)] || D.WORLDS[0];
    return { n: n, name: typeof G.label === 'string' ? G.label : '', day: G.day || 1, rq: G.rq || 0, troopers: G.roster.length, world: w.name,
      tour: G.tour || 1, won: !!G.won, at: +G.at || 0 };
  } catch (e) { return null; }
};
Game.firstEmpty = function (store) { for (var n = 1; n <= Game.SLOTS; n++) if (!Game.peek(store, n)) return n; return 0; };
Game.cleanName = function (s) { return String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30); };
/* the slot's name lives in the save, so a copy or a file keeps it */
function editSlot(store, n, fn) {
  try {
    var o = JSON.parse(store.getItem(Game.slotKey(n)) || 'null');
    if (!o || !o.roster) return 'Slot ' + n + ' is empty';
    fn(o); return '';
  } catch (e) { return 'The save in slot ' + n + ' could not be changed'; }
}
Game.renameSlot = function (store, n, name) { return editSlot(store, n, function (o) { o.label = Game.cleanName(name); store.setItem(Game.slotKey(n), JSON.stringify(o)); }); };
Game.copySlot = function (store, n, m) {
  if (!m || m === n || m > Game.SLOTS) return 'No empty slot to copy into';
  return editSlot(store, n, function (o) { o.label = Game.cleanName((o.label || 'Slot ' + n) + ', copy'); store.setItem(Game.slotKey(m), JSON.stringify(o)); });
};
Game.erase = function (store, n) { try { store.removeItem(Game.slotKey(n)); } catch (e) {} };
/* a save file read back in: anything that does not load as a campaign changes nothing */
Game.importText = function (store, text, n) {
  if (!text || text.length > 4e6) return 'That file is not a Steelfall campaign. Nothing was changed.';
  var G = Game.parse(text);
  if (!G || G.skirmish) return 'That file is not a Steelfall campaign. Nothing was changed.';
  G.label = Game.cleanName(G.label);
  return Game.save(G, store, n) ? '' : 'The save could not be written. Nothing was changed.';
};
Game.parse = function (s) {
  try {
    if (!s) return null;
    var G = JSON.parse(s);
    if (!G || G.v !== 1 || !G.roster || !G.roster.length || !G.stats) return null;
    G.slots = (G.slots || []).filter(function (id) { return D.SUPPORT[id] && G.unlocked[id]; });
    /* saves from before failures were tracked: threat only ever rose from lost drops and waiting, so a company that has
       threat has almost certainly been beaten somewhere. Fleet aid opens on every zone it can currently reach. */
    if (!G.fails) {
      G.fails = {};
      if (G.threat > 0) D.WORLDS.forEach(function (w, wi) { w.zones.forEach(function (z, zi) { if (Game.zoneState(G, wi, zi) === 'open') G.fails[z.id] = 1; }); });
    }
    G.threat = clamp(G.threat || 0, 0, T.threatMax); G.streak = G.streak || 0;
    G.last = G.last || {}; G.augStock = G.augStock || {}; G.bonds = G.bonds || {}; G.cup = G.cup || {}; G.fevo = G.fevo || {}; G.gearShelf = G.gearShelf || [];
    G.logs = G.logs || {}; G.adapt = G.adapt || {}; G.weather = G.weather || {};
    G.fob = G.fob || {}; G.good = G.good || {};      /* saves from before forward operating bases */
    /* zones added since the save was made get weather at once */
    D.WORLDS.forEach(function (w) { w.zones.forEach(function (z) { if (!D.WEATHER[G.weather[z.id]]) G.weather[z.id] = D.ENVS[z.env].weather[0]; }); });
    if (!G.wv) {
      /* a save from before the stories: every zone already cleared has its log */
      Object.keys(G.done || {}).forEach(function (id) { G.logs[id] = 1; });
      /* a campaign won when Glasmere was the last world: the sector is bigger now, and the outer worlds open */
      var gi = D.WORLDS.findIndex(function (w) { return w.id === 'glasmere'; });
      if (G.won && !G.skirmish && (G.world || 0) <= gi && Game.worldDone(G, gi)) { G.won = false; G.world = gi + 1; G.opened = D.WORLDS[gi + 1].name; }
      G.wv = 2;
    }
    if (G.wv < 3) {
      /* a campaign won when the Null Reach was the last world: two signals past the sector edge, and Thornfall opens */
      var ni = D.WORLDS.findIndex(function (w) { return w.id === 'nullreach'; });
      if (G.won && !G.skirmish && (G.world || 0) <= ni && Game.worldDone(G, ni)) { G.won = false; G.world = ni + 1; G.opened = D.WORLDS[ni + 1].name; }
      G.wv = 3;
    }
    /* a save from before attributes and feats: everyone gains theirs, with every point and feat for their level to choose */
    G.roster.concat(G.pool || []).forEach(function (t) { Game.enrich(t); while (t.lvl < D.LVL_MAX && t.xp >= T.xpLvl[t.lvl] && t.price === undefined) t.lvl++; });
    if (!D.DIFF[G.diff]) G.diff = 'normal';
    if (G.event && !Game.eventCast(G, G.event)) G.event = null;
    /* for one day the top two NCO ranks doubled as officer ranks. Anyone who was fitted with augments then keeps
       them and holds the commission that matches; everyone else is simply an NCO again. */
    G.roster.forEach(function (t) { if (t.off === undefined) t.off = t.aug && t.aug.length ? (t.lvl >= 5 ? 2 : 1) : 0; });
    /* before the ladder ran to Colonel, 1 was Lieutenant and 2 Captain: a Lieutenant is now a Second Lieutenant, a Captain
       is still a Captain */
    if (!G.offV) { G.roster.concat(G.memorial || []).forEach(function (t) { if (t.off === 2) t.off = 3; }); G.offV = 2; }
    Game.autoLevel(G);
    return G;
  } catch (e) { return null; }
};

/* ---- tours: once the last world is clear, the same company can go back to the first world, harder ---- */
Game.tourOf = function (G) { return (G && G.tour) || 1; };
/* tiers added to every zone: none on the first tour, 6 on the second, and 3 more on each tour after that */
Game.tourAdd = function (n) { return n > 1 ? 3 * n : 0; };
Game.tier = function (G, z) {
  var t = z.tier + Game.tourAdd(Game.tourOf(G)), soft = Math.max(z.tier, T.tourSoft);
  if (t > soft) t = soft + Math.round((t - soft) * T.tourSoftRate);      /* past tier 16 a tour climbs half as fast, so a zone past 16 still climbs */
  return t;
};
/* for an endless drop this is the pay for each wave beaten */
Game.reward = function (G, z) {
  var e = z.type === 'endless';
  return Math.round(D.rewardFor(Game.tier(G, z), e ? 'clear' : z.type) * (e ? T.endlessPay : 1) * (D.DIFF[G.diff] || D.DIFF.normal).rq);
};
/* the level of anyone Fleet offers: one level more every second world, and 3 more on each tour */
Game.recruitLevel = function (G) { return Math.min(D.LVL_MAX, 1 + Math.floor((G.world || 0) / 2) + 3 * (Game.tourOf(G) - 1) + (Game.fevo(G, 'bunks') >= 2 ? 1 : 0)); };      /* Garrison hall */
Game.TOUR_NAME = ['', 'First tour', 'Second tour', 'Third tour', 'Fourth tour', 'Fifth tour', 'Sixth tour', 'Seventh tour', 'Eighth tour', 'Ninth tour', 'Tenth tour'];
Game.tourName = function (n) { return Game.TOUR_NAME[n] || 'Tour ' + n; };
/* this tour's numbers: the totals since it began */
Game.tourStats = function (G) {
  var s = G.stats, b = G.tourBase || {};
  return { drops: s.drops - (b.drops || 0), wins: s.wins - (b.wins || 0), kills: s.kills - (b.kills || 0), kia: s.kia - (b.kia || 0) };
};
Game.worldOf = function (z) { return D.WORLDS.findIndex(function (w) { return w.zones.some(function (q) { return q.id === z.id; }); }); };
/* a ribbon is the world's id, or 'sector', with the tour after a dash from the second tour on */
function ribbonTag(G, id) { var n = Game.tourOf(G); return id + (n > 1 ? '-' + n : ''); }
function award(G, tag) { G.roster.forEach(function (t) { t.ribbons = t.ribbons || []; if (t.ribbons.indexOf(tag) < 0) t.ribbons.push(tag); }); }
/* a world's boss falls for the first time this tour: its numbers, and a ribbon for everyone on the roster */
function liberate(G, wi) {
  var w = D.WORLDS[wi], s = (G.wlog || {})[wi] || { drops: 1, wins: 1, kills: 0, kia: 0, day: G.day }, tag = ribbonTag(G, w.id);
  award(G, tag);
  return { wi: wi, name: w.name, hue: w.hue, faction: D.FACTIONS[w.faction].name, days: G.day - s.day + 1, drops: s.drops, wins: s.wins, kills: s.kills, kia: s.kia, tag: tag };
}
/* the last world falls: the whole tour, its best, its senior officer and its dead */
function sectorRoll(G) {
  var n = Game.tourOf(G), s = Game.tourStats(G), prev = (G.tours || []).filter(function (r) { return r.n === n - 1; })[0], d0 = prev ? prev.day : 1, tag = ribbonTag(G, 'sector');
  award(G, tag);
  var top = G.roster.slice().sort(function (a, b) { return b.kills - a.kills || b.lvl - a.lvl || a.id - b.id; }).slice(0, 3).map(function (t) {
    return { name: Game.rankOf(t) + ' ' + t.name, cls: t.cls, kills: t.kills, honors: t.honors || 0 };
  });
  var senior = G.roster.slice().sort(function (a, b) { return (b.off || 0) - (a.off || 0) || b.lvl - a.lvl || b.xp - a.xp || a.id - b.id; })[0];
  var fallen = (G.memorial || []).filter(function (m) { return m.day >= d0; }).map(function (m) { return Game.rankOf(m) + ' ' + m.name; });
  return { tour: n, days: G.day - d0 + 1, drops: s.drops, wins: s.wins, kills: s.kills, kia: s.kia, top: top, senior: senior ? Game.rankName(senior) + ' ' + senior.name : '', fallen: fallen, tag: tag };
}
/* a won tour is written down once, with its numbers */
function logTour(G) {
  var n = Game.tourOf(G);
  G.tours = G.tours || [];
  if (G.tours.some(function (r) { return r.n === n; })) return;
  var s = Game.tourStats(G);
  G.tours.push({ n: n, day: G.day, drops: s.drops, wins: s.wins, kills: s.kills, kia: s.kia });
}
/* start the next tour: the company, the ship, the shelf and the requisition carry over; the worlds, threat and failures start again */
Game.newTour = function (G) {
  if (G.skirmish || !G.won) return 'Clear the last world first';
  logTour(G);
  G.tour = Game.tourOf(G) + 1;
  G.tourBase = { drops: G.stats.drops, wins: G.stats.wins, kills: G.stats.kills, kia: G.stats.kia };
  G.done = {}; G.world = 0; G.won = false; G.fails = {}; G.last = {}; G.threat = 0; G.streak = 0; G.wlog = {};
  delete G.boon;
  Game.rollPool(G);
  return '';
};

/* a ready made veteran company for skirmishes */
Game.skirmish = function (seed) {
  var G = Game.newGame(seed || 7);
  G.skirmish = true; G.roster = [];
  /* one of each class but the Grenadier, so the specialists can be tried too */
  ['rifle', 'heavy', 'sniper', 'medic', 'engineer', 'flamer', 'vanguard', 'scout', 'jumper', 'walker', 'psychic', 'rigger'].forEach(function (cls) { G.roster.push(Game.newTrooper(G, cls, 3)); });
  /* four officers, so augments can be tried without a campaign: a Captain with two and three Second Lieutenants with one each */
  [[6, 3, ['aegis', 'phoenix']], [0, 1, ['arc']], [1, 1, ['gravity']], [7, 1, ['relay']]].forEach(function (o) {
    var t = G.roster[o[0]]; t.off = o[1]; t.aug = o[2];      /* commissioned, still level 3 like the rest */
  });
  Game.spendAll(G);
  G.roster.forEach(function (t) { t.meds = T.medCarry; });      /* a full pouch, since a skirmish has no ship to buy from */
  G.ups = { pod5: 1, slot4: D.UPGRADES.slot4.max, walker: 1 };      /* every call-in slot, so all ten can be tried */
  D.SUPPORT_ORDER.forEach(function (id) { G.unlocked[id] = 1; });
  G.slots = ['lance', 'strafe', 'reinforce', 'barrage'];
  return G;
};

/* ---- previews: a call-in, a fitting, a class, a gear item, up-armor or an augment, played out before it is bought ----
   sj: { kind: 'call' | 'fit' | 'cls' | 'gear' | 'ua' | 'aug', id, cls: the class to show it on, t: the trooper whose bay it
   came from, base: a recruit }. Game.pvVariants lists the levels and evolutions worth seeing; Game.pvScene stages one on
   a small field (Sim.stage); Game.pvRun plays it out of sight and measures it, so the table matches what plays. */
Game.PV_T = 9; Game.PV_W = 720; Game.PV_H = 405; Game.PV_STEP = 1 / 30;
Game.PV_CARD = ['bunks', 'slot4', 'uplink', 'primed', 'medbay', 'trainer'];      /* fittings that change nothing on the field: numbers only */
var PV_DROP = ['pod5', 'pod6', 'podbay', 'shock'];      /* fittings shown on a drop */
var PV_PACK = {      /* the pack each faction sends against a preview, and how many of each */
  brood: [['skitter', 6], ['spitter', 3], ['brute', 1]],
  severed: [['militia', 5], ['gunner', 2], ['rocketeer', 1], ['technical', 1]],
  choir: [['drone', 4], ['roller', 2], ['longshot', 1], ['bulwark', 1]],
  veiled: [['wisp', 6], ['lancer', 2], ['warden', 1]],
  bloom: [['creeper', 5], ['thorn', 2], ['barkhulk', 1]],
  ashen: [['legionary', 4], ['torch', 2], ['ember', 1], ['shieldbearer', 1]]
};
function pvExt(a, b) { var o = {}, k; for (k in a || {}) o[k] = a[k]; for (k in b || {}) o[k] = b[k]; return o; }
function pvUp1(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
/* the class a gear item or an augment suits first */
Game.pvCls = function (kind, id) {
  var pref = kind === 'gear' ? D.GEAR_PREF : D.AUG_PREF;
  if (kind === 'gear' || kind === 'aug') for (var i = 0; i < D.CLASS_ORDER.length; i++) if ((pref[D.CLASS_ORDER[i]] || []).indexOf(id) >= 0) return D.CLASS_ORDER[i];
  return kind === 'ua' ? 'heavy' : 'rifle';
};
/* a trooper made for the preview, or a copy of a real one so it carries its own gear, augments and feats */
function pvTr(cls, lvl, i, base) {
  var t = base ? JSON.parse(JSON.stringify(base)) : Game.enrich({ id: 0, name: D.FIRST[(i * 7 + 3) % D.FIRST.length] + ' ' + D.LAST[(i * 5 + 1) % D.LAST.length], cls: cls, lvl: lvl || 3, xp: 0, trait: '', out: 0, kills: 0, drops: 0, healed: 0, revives: 0, off: 0 });
  t.id = 9001 + i; t.out = 0;
  if (base && lvl) t.lvl = lvl;
  return t;
}
/* troopers in a loose column at x; a pack of the faction around cx, cy, share of the whole, the big ones in the middle;
   lite keeps the common kind and one of the second kind, for one trooper alone */
function pvLine(list, x, o) {
  var n = list.length;
  return list.map(function (t, i) { return pvExt({ tr: t, x: x + (i % 2) * 22, y: Game.PV_H / 2 + (i - (n - 1) / 2) * 38 }, o); });
}
function pvPack(fk, cx, cy, share, lite) {
  var F = D.FACTIONS[fk], ks = [], out = [], list = PV_PACK[fk];
  if (!list) list = Object.keys(F.units).filter(function (k) { var u = F.units[k]; return !u.boss && u.ai !== 'struct' && u.ai !== 'catalyst'; }).slice(0, 3).map(function (k, i) { return [k, i ? 2 : 5]; });
  if (lite) list = list.slice(0, 2).map(function (p, i) { return [p[0], i ? 0 : p[1]]; });
  list.forEach(function (p) { if (F.units[p[0]]) for (var i = 0, n = Math.max(1, Math.round(p[1] * share)); i < n; i++) ks.push(p[0]); });
  ks.reverse().forEach(function (k, i) { var a = i * 2.4, r = i ? 16 + 15 * Math.sqrt(i) : 0; out.push({ k: k, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 1.25 }); });
  return out;
}
/* what a ship fitting gives at level l with f evolutions, in words */
Game.pvFitNote = function (id, l, f) {
  var fe = D.FIT_EVO[id] || [], n = [], e = D.upEff(l);
  if (!l) return 'Not fitted';
  if (id === 'pod5' || id === 'pod6') n.push((id === 'pod5' ? 5 : 6) + ' troopers in each pod');
  else if (id === 'podbay') n.push((1 + l) + ' pods on every drop');
  else if (id === 'bunks') n.push((Game.ROSTER_CAP + T.bunks * e) + ' bunks');
  else if (id === 'reserve3') n.push((2 + l) + ' troopers in reserve');
  else if (id === 'slot4') n.push(Math.min(D.SLOT_MAX, 3 + l) + ' call-ins on every drop');
  else if (id === 'uplink') n.push('command points build ' + Math.round((D.upMul.uplink(l) - 1) * 100) + '% faster');
  else if (id === 'primed') n.push('every drop starts with ' + (T.cpStart + 2 * l) + ' command points');
  else if (id === 'shock') n.push('pod impacts hit ' + Math.round((D.upMul.shockDmg(l) - 1) * 100) + '% harder across a ring ' + Math.round((D.upMul.shockRad(l) - 1) * 100) + '% wider');
  else if (id === 'medbay') n.push('downed troopers die ' + Math.round((1 - D.upMul.medbay(l)) * 100) + '% less often');
  else if (id === 'target') n.push('call-ins scatter ' + Math.round((1 - D.upMul.target(l)) * 100) + '% less in bad weather');
  else if (id === 'trainer') n.push('drills reach level ' + Math.min(D.LVL_MAX, T.drillCap + l + (f >= 2 ? 1 : 0)) + ' and give ' + Math.round(T.drillMore * l * 100) + '% more experience');
  else if (id === 'arm1' || id === 'arm2') n.push('trooper weapons +' + 10 * (id === 'arm1' ? 1 : 1 + e) + '% damage');
  else if (id === 'plate1' || id === 'plate2') n.push('trooper health +' + 12 * (id === 'plate1' ? 1 : 1 + e) + '%');
  else if (id === 'walker') n.push('Strider walkers can be requisitioned');
  fe.slice(0, f).forEach(function (x) { n.push(x[0] + ': ' + x[1]); });
  return pvUp1(n.join('. '));
};
/* the choices a preview offers: { label, note, now, next } and what the scene needs for each */
Game.pvVariants = function (G, sj) {
  var out = [], seen = {}, t = sj.t;
  function add(key, v) { if (!seen[key]) { seen[key] = 1; out.push(v); } }
  function asc(a, c) { return a - c; }
  if (sj.kind === 'call') {
    var s = D.SUPPORT[sj.id], L = Game.cupLvl(G, sj.id), own = !!G.unlocked[sj.id], ev = D.SUPPORT_EVO[sj.id] || [];
    [0, L, L + 1, D.CUP.evo[0], D.CUP.evo[1]].sort(asc).forEach(function (l) {
      var k = D.CUP.evo.indexOf(l), now = own && l === L, next = own ? l === L + 1 : l === 0;
      add(l, { L: l, now: now, next: next, label: (now ? 'Now: ' : own && next ? 'Next: ' : '') + (l ? 'Level ' + l : 'Base') + (k >= 0 && ev[k] ? ', ' + ev[k][0] : ''),
        note: (l ? 'Power +' + Math.round(D.CUP.per * 100 * l) + '%, recharge ' : 'Recharge ') + Math.round(s.cd * Math.max(D.CUP.cdMin, 1 - D.CUP.cd * l)) + ' s' +
          ev.filter(function (e, j) { return l >= D.CUP.evo[j]; }).map(function (e) { return '. ' + e[0] + ': ' + e[1]; }).join('') });
    });
  } else if (sj.kind === 'fit') {
    var id = sj.id, u = D.UPGRADES[id], mx = Game.upMax(id), lv = Game.upLvl(G, id), fn = Game.fevo(G, id), fe = D.FIT_EVO[id] || [], st = [[0, 0], [lv, fn]], nx = '';
    var fAt = function (l) { return mx ? 0 : Math.min(2, Math.floor(l / 5)); };
    if (!mx || lv < mx) { st.push([lv + 1, fAt(lv + 1)]); nx = (lv + 1) + ':' + fAt(lv + 1); }
    else if (fe.length && fn < 2) { st.push([lv, fn + 1]); nx = lv + ':' + (fn + 1); }      /* at the top, the next step is the evolution */
    fe.forEach(function (e, k) { st.push(mx ? [mx, k + 1] : [5 * (k + 1), k + 1]); });
    st.sort(function (a, c) { return a[0] - c[0] || a[1] - c[1]; }).forEach(function (q) {
      var key = q[0] + ':' + q[1], now = q[0] === lv && q[1] === fn, ups = pvExt(G.ups), fv = Game.fevoMap(G);
      ups[id] = q[0];
      if (q[0] && u.need) ups[u.need] = Math.max(1, ups[u.need] || 0);
      if (q[1]) fv[id] = q[1]; else delete fv[id];
      add(key, { l: q[0], f: q[1], ups: ups, fevo: fv, now: now, next: key === nx,
        label: (now ? 'Now: ' : key === nx ? 'Next: ' : '') + (!q[0] ? 'Without' : q[1] ? fe[q[1] - 1][0] + (mx === 1 ? '' : ', level ' + q[0]) : mx === 1 ? 'Fitted' : 'Level ' + q[0]),
        note: Game.pvFitNote(id, q[0], q[1]) });
    });
  } else if (sj.kind === 'gear') {
    var g = D.GEAR[sj.id], mine = t && t.gear ? t.gear[g.slot] : null, cur = mine && mine.k === sj.id ? mine.l || 1 : 0, other = mine && mine.k !== sj.id ? mine : null, gn = cur + 1;
    [0, 1, cur, gn, 5, 10].sort(asc).forEach(function (l) {
      var now = !!t && l === cur, next = l === gn, evn = l && l % 5 === 0 ? Game.gearEvo({ k: sj.id, l: l }) : '';
      add(l, { l: l, now: now, next: next, label: (now ? 'Now: ' : next && t ? 'Next: ' : '') + (l ? 'Level ' + l + (evn ? ', ' + evn : '') : other ? D.GEAR[other.k].name + ' ' + (other.l || 1) : 'Without'),
        note: l ? pvUp1(Game.gearNow({ k: sj.id, l: l })) : other ? 'As now: ' + Game.gearNow(other) : 'Nothing in the ' + D.GEAR_SLOTS[g.slot].toLowerCase() + ' slot' });
    });
  } else if (sj.kind === 'ua') {
    var ul = t ? Math.min(D.UPARMOR.max, t.ua || 0) : 0;
    for (var l = 0; l <= D.UPARMOR.max; l++) out.push({ l: l, now: !!t && l === ul, next: l === Math.min(D.UPARMOR.max, ul + 1),
      label: (t && l === ul ? 'Now: ' : t && l === ul + 1 ? 'Next: ' : '') + Game.uaName(l), note: pvUp1(Game.uaText(l)) });
  } else if (sj.kind === 'aug') {
    var a = D.AUGMENTS[sj.id], has = !!t && (t.aug || []).indexOf(sj.id) >= 0;
    out.push({ on: false, now: !!t && !has, next: false, label: (t && !has ? 'Now: ' : '') + 'Without', note: 'The same squad without it' });
    out.push({ on: true, now: has, next: !has, label: (has ? 'Now: ' : '') + 'With ' + a.name, note: a.text });
  } else {
    var c = D.CLASSES[sj.id], b0 = sj.base;
    (b0 ? [b0.lvl, 5, 10] : [1, 3, 5, 10]).sort(asc).forEach(function (l) {
      var now = !!b0 && l === b0.lvl;
      add(l, { lvl: l, now: now, next: b0 ? now : l === 3, label: (now ? 'As they are, level ' : 'Level ') + l,
        note: c.ab.name + ' every ' + Math.round(c.ab.cd * (l >= 3 ? 0.75 : 1)) + ' s' + (sj.id === 'medic' && l >= 3 ? ', and a downed trooper can be revived' : '') +
          (l > 1 ? '. ' + Math.round(100 * T.lvlHp * (l - 1)) + '% more health and ' + Math.round(100 * T.lvlDmg * (l - 1)) + '% more damage than level 1' : '') });
    });
  }
  return out;
};
/* the scene for one choice: Sim.stage options in sc.o, and the call-in the preview makes at sc.callAt */
Game.pvScene = function (G, sj, v, fk) {
  var cy = Game.PV_H / 2, o = { seed: 11, faction: fk, env: 'ash', weather: 'clear', tier: 3, w: Game.PV_W, h: Game.PV_H, ups: G.ups || {}, cup: G.cup || {}, fevo: Game.fevoMap(G) };
  var sc = { o: o, dur: Game.PV_T, callAt: 1 }, t, sq, id;
  if (sj.kind === 'fit') { o.ups = v.ups; o.fevo = v.fevo; }
  if (sj.kind === 'call' || (sj.kind === 'fit' && (sj.id === 'reserve3' || sj.id === 'target'))) {
    /* the squad holds on the left; the call-in goes in on a pack asleep on the right, or among the squad */
    id = sj.kind === 'call' ? sj.id : sj.id === 'reserve3' ? 'reinforce' : 'lance';
    if (sj.kind === 'call') { o.cup = pvExt(o.cup); o.cup[id] = v.L; }
    var evac = id === 'shuttle' || id === 'teleport', px = evac ? 470 : 540;
    sq = pvLine([pvTr('rifle', 3, 0), pvTr('heavy', 3, 1), pvTr(evac ? 'rifle' : 'medic', 3, 2), pvTr('engineer', 3, 3)], 96, { ord: 'hold' });
    if (id === 'reinforce' || evac) o.reserves = [pvTr('rifle', 3, 4), pvTr('scout', 3, 5), pvTr('heavy', 3, 6), pvTr('flamer', 3, 7)];
    if (evac) { sq[1].down = 1; sq[1].x = 205; sq[1].y = cy + 20; }
    if (id === 'supply') sq.forEach(function (q) { q.hp = 0.4; q.ab = 30; });
    if (id === 'weather') o.weather = 'storm';
    if (sj.id === 'target') o.weather = 'fog';      /* fog scatters every call-in */
    o.supports = [id]; o.squad = sq; o.foes = pvPack(fk, px, cy, 1); o.camp = { x: px, y: cy };
    sc.call = { id: id, x: px, y: cy, ang: 0 }; sc.callId = id; sc.evac = evac;
    if (id === 'reinforce') sc.call.x = 300;
    else if (id === 'supply') sc.call.x = 150;
    else if (D.SUPPORT[id].pod) sc.call.x = 330;
    else if (evac) { sc.call.x = sq[1].x + (id === 'shuttle' ? 30 : 0); sc.call.y = sq[1].y; }
    if (sj.id === 'target') sc.mark = 'AIMED HERE';
  } else if (sj.kind === 'fit' && PV_DROP.indexOf(sj.id) >= 0) {
    /* a real drop onto the edge of a pack: the pods, their blast and what comes out of them */
    var seats = 4 + (o.ups.pod5 ? 1 : 0) + (o.ups.pod6 ? 1 : 0), cl = ['rifle', 'heavy', 'medic', 'engineer', 'flamer', 'scout'].slice(0, seats), nw = Math.min(3, o.ups.podbay || 0), k;
    o.squad = cl.map(function (c, j) { return { tr: pvTr(c, 3, j) }; });
    o.wings = [];
    for (k = 0; k < nw; k++) o.wings.push(cl.map(function (c, j) { return pvTr(c, 3, 10 + 10 * k + j); }));
    o.foes = pvPack(fk, 480, cy, 1.3); o.camp = { x: 480, y: cy };
    o.drop = [{ x: 410, y: cy }].concat(o.wings.map(function (w, j) { return { x: 450 + 40 * j, y: j % 2 ? cy + 125 : cy - 125 }; }));
  } else if (sj.kind === 'fit') {
    /* armory, plating and the walker bay: the squad against a pack that comes at once */
    var dl = ['rifle', 'heavy', 'rifle', 'medic'].map(function (c, j) { return pvTr(c, 3, j); });
    if (sj.id === 'walker' && o.ups.walker) dl.push(pvTr('walker', 3, 4));
    o.squad = pvLine(dl, 150, { ord: 'push' }); o.foes = pvPack(fk, 480, cy, 1.4); o.awake = true;
  } else if (sj.kind === 'gear' || sj.kind === 'ua') {
    /* one trooper alone against a small pack */
    t = pvTr(sj.cls, 0, 0, sj.t);
    if (sj.kind === 'ua') t.ua = v.l;
    else { var sl = D.GEAR[sj.id].slot; t.gear = pvExt(t.gear); if (v.l) t.gear[sl] = { k: sj.id, l: v.l }; else if (t.gear[sl] && t.gear[sl].k === sj.id) delete t.gear[sl]; }
    o.squad = [{ tr: t, x: 190, y: cy, ord: 'push' }]; o.foes = pvPack(fk, 470, cy, 0.35, true); o.awake = true; o.tier = 1;
  } else if (sj.kind === 'aug') {
    /* the trooper with two squadmates, powers ready a second in */
    t = pvTr(sj.cls, 0, 0, sj.t);
    var keep = (t.aug || []).filter(function (q) { return q !== sj.id; }), al;
    t.aug = v.on ? [sj.id].concat(keep) : keep;
    al = [t, pvTr('rifle', 3, 1), pvTr(sj.id === 'phoenix' ? 'rifle' : 'medic', 3, 2)];
    if (sj.id === 'mechlink') al.push(pvTr('walker', 3, 3));
    o.squad = pvLine(al, 160, { ord: 'push', pw: 1 });
    if (sj.id === 'adrenal') o.squad[0].hp = 0.35;
    if (sj.id === 'phoenix') o.squad[0].hp = 0.08;      /* close to falling, so the core fires */
    o.foes = pvPack(fk, 470, cy, 0.9); o.awake = true;
  } else {
    /* the class with two Riflemen, its ability ready a moment in; a Medic gets a downed trooper to reach */
    t = pvTr(sj.id, v.lvl, 0, sj.base);
    o.squad = pvLine([t, pvTr('rifle', 3, 1), pvTr('rifle', 3, 2)], 170, { ord: 'push' });
    o.squad[0].ab = 1.5;
    if (sj.id === 'medic') o.squad[1].down = 1;
    o.foes = pvPack(fk, 480, cy, 0.9); o.awake = true;
  }
  return sc;
};
/* the preview's own move: the call-in, once, at sc.callAt */
Game.pvScript = function (b, sc) {
  var c = sc.call;
  if (!c || sc.called || b.t < sc.callAt) return;
  sc.called = true;
  if (!Sim.call(b, c.id, c.x, c.y, c.ang || 0) && sc.mark && !b.headless) b.fx.push({ k: 'text', x: c.x, y: c.y - 20, s: sc.mark, c: '#ffcf5a' });
};
/* one choice played out of sight for the whole scene: kills, damage dealt, the squad's health lost as a share, troopers
   down, when the field was clear (-1 for not), the call-in's own kills and the troopers taken aboard */
Game.pvRun = function (G, sj, v, fk) {
  var sc = Game.pvScene(G, sj, v, fk), b = Sim.stage(sc.o), dt = Game.PV_STEP, n = Math.round(sc.dur / dt), clear = -1, i, k, dealt = 0, lost = 0, all = 0, down = 0;
  b.headless = true;
  for (i = 0; i < n; i++) { Game.pvScript(b, sc); Sim.step(b, dt); if (clear < 0 && b.landed && b.enemies === 0) clear = b.t; }
  for (k in b.stats.dmgT) dealt += b.stats.dmgT[k];
  b.deployed.forEach(function (u) { all += u.max; if (u.alive) lost += Math.max(0, u.max - u.hp); else { lost += u.max; down++; } });
  return { kills: b.kills, dealt: Math.round(dealt), lost: all ? Math.round(100 * lost / all) : 0, down: down, clear: clear,
    call: sc.callId ? b.callKills[sc.callId] || 0 : null, evac: sc.evac ? b.stats.evac : null };
};

})(typeof window !== 'undefined' ? window : globalThis);
