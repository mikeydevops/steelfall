/* Steelfall screens, input and the frame loop. */
(function (root) {
'use strict';
var SF = root.SF, D = SF.D, Sim = SF.Sim, Game = SF.Game, R = SF.Render, T = D.TUNE, Space = SF.Space, SV = SF.SpaceView;
var SET_KEY = 'steelfall-settings-v1', STEP = 1 / 30;
var app, toastEl, bg, bgx;
var S = SF.state = {
  screen: 'title', G: null, slot: 1, naming: 0, tab: 'sector', world: 0, zone: null, faction: null, pod: [], res: [], aid: [], b: null,
  ui: {}, speed: 1, paused: false, auto: false, acc: 0, autoT: 0, hudT: 0, ended: false, endT: 0, report: null,
  touch: false, extractArm: 0, modal: null, sk: { env: 'jungle', weather: 'clear', faction: 'brood', type: 'clear', tier: 4, orbit: 'on' }, o: null, ospec: null, oui: {}, oacc: 0, oend: false,
  set: { sound: false, music: false, speed: 1, auto: false }
};

var store = (function () {
  try { var k = '__sf_probe'; root.localStorage.setItem(k, '1'); root.localStorage.removeItem(k); return root.localStorage; }
  catch (e) { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; }
})();

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function $(s) { return document.querySelector(s); }
function toast(msg, ms) { toastEl.textContent = msg; toastEl.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.className = ''; }, ms || 2200); }
function saveSet() { try { store.setItem(SET_KEY, JSON.stringify(S.set)); } catch (e) {} }
function saveGame() { if (S.G && !S.G.skirmish) { S.G.at = Date.now(); Game.save(S.G, store, S.slot); } }
function rank(t) { return Game.rankOf(t) + ' ' + t.name; }      /* NCO rank by level, or the officer rank for a commissioned officer */
function count(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
/* the field's size now: it grows when new ground opens */
function fW() { return S.b ? S.b.W || D.W : D.W; }
function fH() { return S.b ? S.b.H || D.H : D.H; }
function cls3(k) { return D.CODE[k]; }
function chip(k) { return '<span class="chip" style="background:' + D.CLASSES[k].color + '">' + cls3(k) + '</span>'; }
function pips(n, of) { var h = ''; for (var i = 0; i < of; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return h; }

/* ------------------------------------------------------------------ sound, off unless switched on.
   Every sound is built from layers: a click for the hit, a body, a sub thump under it and a noise tail,
   with a quieter square or saw voice on top for the arcade edge. All of it runs through one bus:
   soft saturation, a compressor that glues the layers, and a short generated room for the big ones. */
var AC = null, MIX = null, lastS = {}, ends = [];
function tanh(x) { var e = Math.exp(2 * x); return (e - 1) / (e + 1); }
function mixer(ctx) {
  var i, c, d, x, len, curve = new Float32Array(2048);
  var bus = ctx.createGain(), sat = ctx.createWaveShaper(), comp = ctx.createDynamicsCompressor(), out = ctx.createGain();
  for (i = 0; i < 2048; i++) { x = i / 1023.5 - 1; curve[i] = tanh(2.4 * x) / tanh(2.4); }
  sat.curve = curve; sat.oversample = '2x';
  comp.threshold.value = -18; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
  bus.gain.value = 0.7; out.gain.value = 0.85;
  bus.connect(sat); sat.connect(comp); comp.connect(out); out.connect(ctx.destination);
  len = Math.floor(ctx.sampleRate * 1.4);
  var ir = ctx.createBuffer(2, len, ctx.sampleRate), verb = ctx.createGain(), conv = ctx.createConvolver(), wet = ctx.createGain();
  for (c = 0; c < 2; c++) { d = ir.getChannelData(c); for (i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  conv.buffer = ir; wet.gain.value = 0.3;
  verb.connect(conv); conv.connect(wet); wet.connect(comp);
  len = ctx.sampleRate * 2;
  var noise = ctx.createBuffer(1, len, ctx.sampleRate); d = noise.getChannelData(0);
  for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return { ctx: ctx, bus: bus, verb: verb, noise: noise };
}
/* an envelope into the bus, with an optional send to the room */
function amp(M, t, vol, att, dur, send) {
  var g = M.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dur);
  g.connect(M.bus);
  if (send) { var r = M.ctx.createGain(); r.gain.value = send; g.connect(r); r.connect(M.verb); }
  return g;
}
/* a pitched voice: wave, start and end pitch, length, level, attack, room send */
function tone(M, t, type, f0, f1, dur, vol, att, send) {
  var o = M.ctx.createOscillator(), a = att || 0.002;
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + a + dur);
  o.connect(amp(M, t, vol, a, dur, send)); o.start(t); o.stop(t + a + dur + 0.05);
}
/* filtered noise: filter, start and end cutoff, resonance, length, level, attack, room send */
function hiss(M, t, ft, f0, f1, q, dur, vol, att, send) {
  var n = M.ctx.createBufferSource(), fl = M.ctx.createBiquadFilter(), a = att || 0.001;
  n.buffer = M.noise; n.loop = true;
  fl.type = ft; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + a + dur);
  n.connect(fl); fl.connect(amp(M, t, vol, a, dur, send)); n.start(t, Math.random() * 1.5); n.stop(t + a + dur + 0.05);
}
/* kind: [shortest gap between two, how long it rings, always plays, recipe(mix, time, pitch)] */
var SND = {
  pop: [0.06, 0.3, 0, function (M, t, p) {   /* a grenade or a small blast */
    hiss(M, t, 'highpass', 2500, 2500, 0.7, 0.025, 0.5);
    hiss(M, t, 'lowpass', 3200 * p, 260, 0.9, 0.22, 0.75, 0, 0.18);
    tone(M, t, 'sine', 150 * p, 45, 0.18, 0.9);
    tone(M, t, 'square', 620 * p, 120, 0.07, 0.08);
  }],
  boom: [0.09, 0.9, 1, function (M, t, p) {   /* a heavy blast: a crack, a rolling body, a deep thump */
    hiss(M, t, 'highpass', 3000, 3000, 0.7, 0.03, 0.7);
    hiss(M, t, 'lowpass', 2400 * p, 70, 0.8, 0.85, 1.0, 0.004, 0.4);
    hiss(M, t + 0.05, 'bandpass', 700, 180, 1.6, 0.5, 0.35, 0.02, 0.3);
    tone(M, t, 'sine', 120 * p, 30, 0.6, 1.1);
    tone(M, t, 'square', 240 * p, 45, 0.22, 0.12);
  }],
  pod: [0.15, 1.4, 1, function (M, t, p) {   /* the drop pod: a metal clang over a huge thump and a long dust roll */
    hiss(M, t, 'highpass', 2000, 2000, 0.7, 0.04, 0.8);
    tone(M, t, 'triangle', 430 * p, 400 * p, 0.5, 0.2, 0, 0.5);
    tone(M, t, 'sine', 690 * p, 660 * p, 0.6, 0.12, 0, 0.5);
    tone(M, t, 'square', 1135 * p, 1090 * p, 0.25, 0.05, 0, 0.5);
    tone(M, t, 'sine', 95 * p, 24, 1.0, 1.3);
    hiss(M, t, 'lowpass', 2600, 55, 0.7, 1.3, 1.0, 0.005, 0.5);
  }],
  lance: [0.2, 1.8, 1, function (M, t, p) {   /* the orbital lance: a rising whine, then the strike */
    tone(M, t, 'sawtooth', 300 * p, 2600 * p, 0.22, 0.1, 0.02);
    hiss(M, t, 'bandpass', 800, 6000, 3, 0.22, 0.25, 0.15);
    var s = t + 0.24;
    hiss(M, s, 'highpass', 4000, 4000, 0.7, 0.05, 0.9);
    hiss(M, s, 'lowpass', 7000, 60, 0.7, 1.4, 1.1, 0.004, 0.6);
    tone(M, s, 'sine', 80 * p, 20, 1.3, 1.4);
    tone(M, s, 'sawtooth', 1600 * p, 60, 0.9, 0.14, 0, 0.4);
  }],
  tele: [0.12, 0.9, 1, function (M, t, p) {   /* a teleport: a rising shimmer, a ping at the top, a soft thump under it */
    tone(M, t, 'sine', 320 * p, 1800 * p, 0.45, 0.12, 0.02, 0.5);
    tone(M, t, 'triangle', 640 * p, 3200 * p, 0.4, 0.05, 0.02, 0.6);
    hiss(M, t, 'bandpass', 2000, 9000, 3, 0.5, 0.25, 0.05, 0.6);
    tone(M, t + 0.42, 'sine', 1800 * p, 2400 * p, 0.3, 0.06, 0.003, 0.7);
    tone(M, t, 'sine', 90, 50, 0.3, 0.3);
  }],
  zap: [0.08, 0.35, 0, function (M, t, p) {   /* ion and lightning: a sharp electric snap */
    tone(M, t, 'square', 1900 * p, 180, 0.2, 0.12, 0, 0.25);
    tone(M, t, 'sawtooth', 2600 * p, 500, 0.14, 0.08);
    hiss(M, t, 'bandpass', 5200, 1800, 4, 0.16, 0.5, 0, 0.25);
    tone(M, t, 'sine', 130 * p, 50, 0.16, 0.6);
  }],
  down: [0.12, 0.6, 0, function (M, t, p) {   /* a trooper down */
    tone(M, t, 'sine', 110 * p, 40, 0.25, 0.9);
    tone(M, t, 'sawtooth', 330 * p, 110, 0.45, 0.13, 0.005, 0.3);
    tone(M, t, 'square', 165 * p, 55, 0.5, 0.07, 0.005, 0.3);
    hiss(M, t, 'lowpass', 900, 120, 0.7, 0.2, 0.35);
  }],
  alert: [0.25, 0.4, 0, function (M, t) {   /* a camp wakes */
    tone(M, t, 'square', 660, 660, 0.08, 0.09, 0.003, 0.25);
    tone(M, t, 'triangle', 330, 330, 0.08, 0.15, 0.003);
    tone(M, t + 0.1, 'square', 990, 990, 0.14, 0.09, 0.003, 0.3);
    tone(M, t + 0.1, 'triangle', 495, 495, 0.14, 0.15, 0.003);
  }],
  jet: [0.3, 1.4, 0, function (M, t, p) {   /* aircraft overhead */
    hiss(M, t, 'bandpass', 350, 2600, 1.1, 0.7, 0.7, 0.45, 0.3);
    tone(M, t, 'sawtooth', 110 * p, 70, 0.8, 0.07, 0.4);
    tone(M, t, 'sine', 55, 45, 0.7, 0.5, 0.45);
  }],
  shot: [0.07, 0.08, 0, function (M, t, p) {   /* small arms, quiet and thinned out so a firefight is a rattle, not a wall */
    hiss(M, t, 'bandpass', 2400 * p, 900, 1, 0.05, 0.28, 0, 0.06);
    tone(M, t, 'sine', 170 * p, 60, 0.05, 0.3);
    tone(M, t, 'square', 900 * p, 300, 0.025, 0.03);
  }],
  gat: [0.06, 0.08, 0, function (M, t, p) {   /* gunship cannons and the Spectre's 25 mm */
    hiss(M, t, 'bandpass', 1500 * p, 700, 1.2, 0.045, 0.32, 0, 0.1);
    tone(M, t, 'sine', 120 * p, 50, 0.05, 0.4);
  }],
  bof: [0.2, 0.35, 0, function (M, t, p) {   /* the Spectre's 40 mm */
    hiss(M, t, 'lowpass', 2800 * p, 180, 0.8, 0.28, 0.65, 0, 0.3);
    tone(M, t, 'sine', 105 * p, 38, 0.28, 0.9);
    tone(M, t, 'square', 320 * p, 80, 0.08, 0.08);
  }],
  how: [0.4, 1.0, 1, function (M, t, p) {   /* the Spectre's 105 mm leaving the barrel */
    hiss(M, t, 'highpass', 2500, 2500, 0.7, 0.03, 0.6);
    hiss(M, t, 'lowpass', 1000 * p, 50, 0.8, 0.9, 0.85, 0.003, 0.5);
    tone(M, t, 'sine', 62 * p, 22, 0.9, 1.3);
  }],
  horn: [0.8, 1.4, 1, function (M, t) {   /* a wave comes in */
    tone(M, t, 'sawtooth', 110, 104, 1.1, 0.1, 0.08, 0.45);
    tone(M, t, 'sawtooth', 110.9, 104.8, 1.1, 0.08, 0.08, 0.45);
    tone(M, t, 'square', 165, 156, 1.0, 0.04, 0.1, 0.45);
    tone(M, t, 'sine', 55, 52, 1.1, 0.55, 0.08);
  }],
  lvl: [0.15, 0.6, 1, function (M, t) {   /* a level gained in the field */
    [523, 659, 784, 1047].forEach(function (f, i) {
      tone(M, t + i * 0.055, 'square', f, f, 0.1, 0.06, 0.002, 0.35);
      tone(M, t + i * 0.055, 'triangle', f / 2, f / 2, 0.1, 0.12, 0.002);
    });
    tone(M, t + 0.22, 'sine', 2093, 2093, 0.35, 0.05, 0.002, 0.5);
    tone(M, t, 'sine', 131, 131, 0.3, 0.3, 0.005);
  }],
  item: [0.1, 0.4, 0, function (M, t) {   /* a supply picked up */
    tone(M, t, 'square', 1319, 1319, 0.05, 0.06, 0.002, 0.3);
    tone(M, t + 0.06, 'square', 1760, 1760, 0.22, 0.06, 0.002, 0.4);
    tone(M, t + 0.06, 'triangle', 880, 880, 0.22, 0.1, 0.002);
  }],
  buy: [0.1, 0.4, 0, function (M, t) {   /* an upgrade bought */
    tone(M, t, 'square', 784, 784, 0.06, 0.05, 0.002, 0.25);
    tone(M, t + 0.07, 'square', 1175, 1175, 0.16, 0.05, 0.002, 0.35);
    tone(M, t, 'sine', 98, 60, 0.12, 0.5);
    hiss(M, t, 'bandpass', 3000, 3000, 2, 0.04, 0.2);
  }]
};
function audioUp() {
  if (!AC) { AC = new (root.AudioContext || root.webkitAudioContext)(); MIX = mixer(AC); }
  if (AC.state === 'suspended' && AC.resume) AC.resume();
  return AC;
}
function sound(kind) {
  var c = SND[kind];
  if (!c || !S.set.sound) return;
  try {
    var now = audioUp().currentTime;
    if (lastS[kind] && now - lastS[kind] < c[0]) return;
    ends = ends.filter(function (e) { return e > now; });
    if (!c[2] && ends.length >= 10) return;   /* a cap on voices so a big fight does not smear; the big ones always get through */
    lastS[kind] = now; ends.push(now + c[1]);
    c[3](MIX, now + 0.005, 0.94 + Math.random() * 0.12);
  } catch (e) {}
}
/* renders every sound offline and measures it, without playing anything: peak, loudness, length and the share under 150 Hz */
function soundCheck() {
  var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext, kinds = Object.keys(SND).concat(['fanfare', 'fanfare big']);
  return Promise.all(kinds.map(function (k) {
    var ctx = new OAC(2, 44100 * 3, 44100), M = mixer(ctx);
    if (k === 'fanfare' || k === 'fanfare big') fanfareVoices(M, 0.01, k === 'fanfare big'); else SND[k][3](M, 0.01, 1);
    return ctx.startRendering().then(function (buf) {
      var d = buf.getChannelData(0), pk = 0, sq = 0, lq = 0, lp = 0, last = 0, bad = 0, i, v;
      for (i = 0; i < d.length; i++) {
        v = d[i]; if (v !== v) { bad++; continue; }
        lp += 0.021 * (v - lp); lq += lp * lp; sq += v * v;
        if (Math.abs(v) > pk) pk = Math.abs(v);
        if (Math.abs(v) > 0.002) last = i;
      }
      return { kind: k, peak: +pk.toFixed(3), rms: +Math.sqrt(sq / d.length).toFixed(4), sub: sq ? +(lq / sq).toFixed(2) : 0, len: +(last / 44100).toFixed(2), nan: bad };
    });
  }));
}
R.sound = sound;

/* ------------------------------------------------------------------ music
   A slow score built on the spot, never a file: one theme for the sector (the title and the ship) and one for each world
   (its briefings, drops and debriefs). The zone's ground lays its own texture over the theme, and an awake fight brings in
   the fight score over it. It runs into the same mixer as the sounds, so a blast pushes it down. Off unless Music is on. */
var MUS = { G: null, I: null, timer: 0, gest: false, vol: 0.55 };
var MODES = {
  dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], whole: [0, 2, 4, 6, 8, 10], ionian: [0, 2, 4, 5, 7, 9, 11]
};
/* root: the drone's MIDI note. step: seconds a beat; bar: beats a bar; hold: bars a chord; prog: the chords, as scale steps.
   notes: how often the lead plays; lo and hi: its range in scale steps, two octaves over the root. tex: the texture with no ground under it.
   lvl: the theme's level, set by musicCheck so every theme plays at one loudness */
var THEMES = {
  sector: { name: 'Fleet Station', lvl: 0.46, root: 36, mode: 'mixo', step: 0.6, bar: 8, hold: 2, prog: [0, 6, 3, 0, 5, 3, 6, 4], pad: 'warm', drone: 'sine', lead: 'horn', notes: 0.08, lo: 0, hi: 9, tex: 'stars' },
  verdance: { name: 'Quiet Canopy', lvl: 0.29, root: 38, mode: 'dorian', step: 0.42, bar: 8, hold: 2, prog: [0, 3, 0, 6, 0, 3, 4, 6], pad: 'soft', drone: 'triangle', lead: 'marimba', notes: 0.2, lo: 0, hi: 11 },
  dustreach: { name: 'Severed Ground', lvl: 0.48, root: 40, mode: 'phrygian', step: 0.5, bar: 8, hold: 2, prog: [0, 1, 0, 6], pad: 'reed', drone: 'sawtooth', lead: 'twang', notes: 0.13, lo: -2, hi: 8 },
  korrin: { name: 'The Foundry Hymn', lvl: 0.35, root: 36, mode: 'harmonic', step: 0.375, bar: 8, hold: 2, prog: [0, 5, 3, 4], pad: 'organ', drone: 'square', lead: 'anvil', notes: 0.07, lo: 0, hi: 7, pulse: 'x..x..x.' },
  glasmere: { name: 'Singing Ice', lvl: 0.29, root: 45, mode: 'lydian', step: 0.6, bar: 8, hold: 2, prog: [0, 1, 0, 4], pad: 'glass', drone: 'sine', lead: 'bell', notes: 0.15, lo: 2, hi: 12 },
  myrrhwood: { name: 'The Bloom', lvl: 0.32, root: 35, mode: 'aeolian', step: 0.55, bar: 8, hold: 2, prog: [0, 5, 2, 6], pad: 'wobble', drone: 'triangle', lead: 'drop', notes: 0.12, lo: 0, hi: 9 },
  ironfall: { name: 'Home Fleet Graveyard', lvl: 0.53, root: 31, mode: 'aeolian', step: 0.6, bar: 8, hold: 2, prog: [0, 5, 6, 0, 3, 5, 4, 0], pad: 'brass', drone: 'sawtooth', lead: 'horn', notes: 0.06, lo: 0, hi: 7 },
  stormhold: { name: 'Lightning Towers', lvl: 0.46, root: 42, mode: 'harmonic', step: 0.25, bar: 16, hold: 1, prog: [0, 5, 3, 4], pad: 'dark', drone: 'sawtooth', arp: 1, notes: 0, pulse: 'x.......x.....x.' },
  /* the march for a freed world or a cleared sector: tune is the melody as [scale step, eighths], null a rest; fadeIn: seconds to come in */
  triumph: { name: 'Victory March', lvl: 0.36, root: 38, mode: 'ionian', step: 0.25, bar: 8, hold: 1, prog: [0, 3, 4, 0, 5, 3, 4, 0], pad: 'brass', drone: null, notes: 0, lo: 0, hi: 7, fadeIn: 0.4,
    tune: [[4, 1], [4, 1], [4, 1], [7, 5], [8, 2], [7, 2], [5, 2], [3, 2], [4, 3], [6, 1], [8, 2], [6, 2], [7, 6], [null, 2],
      [5, 2], [7, 2], [9, 2], [7, 2], [8, 3], [7, 1], [5, 2], [3, 2], [4, 2], [6, 2], [8, 2], [10, 2], [9, 2], [7, 6]] },
  nullreach: { name: 'The First Rift', lvl: 0.26, root: 37, mode: 'whole', step: 0.8, bar: 8, hold: 2, prog: [0, 2, 1, 3], pad: 'void', drone: 'sine', glide: 1, lead: 'swell', notes: 0.07, lo: 0, hi: 8 },
  thornfall: { name: 'Root and Thorn', lvl: 0.31, root: 33, mode: 'dorian', step: 0.7, bar: 8, hold: 2, prog: [0, 6, 3, 6], pad: 'wobble', drone: 'triangle', lead: 'marimba', notes: 0.1, lo: -2, hi: 7 },
  cinderhold: { name: 'The Pyre March', lvl: 0.36, root: 34, mode: 'phrygian', step: 0.4, bar: 8, hold: 2, prog: [0, 1, 5, 1], pad: 'organ', drone: 'sawtooth', lead: 'anvil', notes: 0.06, lo: 0, hi: 7, pulse: 'x...x.x.' }
};
/* the pads: oscillator shapes and their detune in cents, the lowpass, the level; sweep opens the filter, vib wobbles, sink sags the pitch, up lifts an octave */
var PADS = {
  warm: { w: ['sawtooth', 'sawtooth'], det: [-7, 7], lp: 950, v: 0.03 },
  soft: { w: ['triangle', 'sine'], det: [0, 1200], lp: 3000, v: 0.05 },
  reed: { w: ['sawtooth', 'triangle'], det: [0, -1200], lp: 760, q: 4, v: 0.035 },
  organ: { w: ['square', 'sine'], det: [-4, 1200], lp: 1100, v: 0.03 },
  glass: { w: ['sine', 'sine'], det: [0, 1200], lp: 6000, v: 0.04, up: 12 },
  wobble: { w: ['triangle', 'triangle'], det: [-14, 14], lp: 1800, v: 0.05, vib: 1 },
  brass: { w: ['sawtooth', 'sawtooth'], det: [-5, 5], lp: 1300, v: 0.032, sweep: 1 },
  dark: { w: ['sawtooth', 'sawtooth'], det: [-9, 9], lp: 520, q: 2, v: 0.04 },
  void: { w: ['sine', 'triangle'], det: [0, -1195], lp: 1800, v: 0.05, sink: 1 }
};
/* struck leads as partials: frequency ratio, level, seconds to fade */
var STRIKES = {
  marimba: [[1, 1, 0.9], [4, 0.22, 0.2], [9.8, 0.05, 0.07]],
  bell: [[1, 1, 2.6], [2.4, 0.45, 1.4], [4.1, 0.2, 0.7], [5.9, 0.08, 0.35]],
  anvil: [[1, 1, 1.6], [2.76, 0.6, 1], [5.4, 0.35, 0.45], [8.93, 0.15, 0.22]]
};
/* each ground's texture, how likely it is on a beat, and the world whose theme a skirmish on that ground plays */
var MTEX = { jungle: 'chirp', marsh: 'drip', dunes: 'wind', ruins: 'creak', ash: 'rumble', tundra: 'howl', shard: 'chime', spore: 'bubble', wreck: 'groan', 'static': 'crackle', 'void': 'rift' };
var TEXP = { chirp: 0.07, drip: 0.06, wind: 0.04, creak: 0.03, rumble: 0.03, howl: 0.04, chime: 0.05, bubble: 0.05, groan: 0.025, crackle: 0.05, rift: 0.03, stars: 0.05 };
var ENVWORLD = { jungle: 'verdance', marsh: 'verdance', dunes: 'dustreach', ruins: 'dustreach', ash: 'korrin', tundra: 'glasmere', shard: 'glasmere', spore: 'myrrhwood', wreck: 'ironfall', 'static': 'stormhold', 'void': 'nullreach' };

function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function mOsc(c, type, f, t, end, det) {
  var o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f, t); o.detune.setValueAtTime(det || 0, t);
  o.start(t); o.stop(end); return o;
}
/* an envelope into dest: rise, hold, fall away */
function mEnv(c, t, vol, atk, hold, rel, dest) {
  var g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + atk);
  if (hold > 0) g.gain.setValueAtTime(vol, t + atk + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + hold + rel);
  g.connect(dest); return g;
}
function mFilter(c, type, f, q) { var x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || 0.7; return x; }
function mNoise(G, t, end) { var s = G.ctx.createBufferSource(); s.buffer = G.noise; s.loop = true; s.start(t, Math.random() * 1.5); s.stop(end); return s; }
/* the MIDI note a scale step lands on, raised by oct semitones over the theme's root */
function mNote(I, deg, oct) { var sc = I.sc, n = sc.length, o = Math.floor(deg / n); return I.th.root + oct + o * 12 + sc[deg - o * n]; }
function mTone(I, deg) { var L = I.sc.length, x = ((deg - I.cd) % L + L) % L; return x === 0 || x === 2 || x === 4; }

/* the music's own long, dark room and its level, feeding dest (the sound mixer's bus) */
function musicGraph(ctx, dest) {
  var i, c, d, v, sr = ctx.sampleRate, len = Math.floor(sr * 3.2);
  var bus = ctx.createGain(), room = ctx.createConvolver(), wet = ctx.createGain(), out = ctx.createGain(), ir = ctx.createBuffer(2, len, sr);
  for (c = 0; c < 2; c++) { d = ir.getChannelData(c); v = 0; for (i = 0; i < len; i++) { v = v * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = v * Math.pow(1 - i / len, 2.4); } }
  room.buffer = ir; wet.gain.value = 0.6; out.gain.value = MUS.vol;
  bus.connect(out); bus.connect(room); room.connect(wet); wet.connect(out); out.connect(dest);
  len = sr * 2;
  var noise = ctx.createBuffer(1, len, sr); d = noise.getChannelData(0);
  for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return { ctx: ctx, bus: bus, out: out, noise: noise };
}
/* one playing theme: its own fade, and an echo for the lead */
function mInst(G, key, env, t) {
  var th = THEMES[key], c = G.ctx, g = c.createGain(), echo = c.createDelay(2), fb = c.createGain(), dark = mFilter(c, 'lowpass', 2200), back = c.createGain();
  var duck = c.createGain(), fg = c.createGain(), fsend = c.createGain(), k = Math.max(1, Math.round(th.step / FIGHT.step));
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(th.lvl || 1, t + (th.fadeIn || 4)); g.connect(duck); duck.connect(G.bus);
  fg.gain.value = FIGHT.lvl; fsend.gain.value = FIGHT.room; fg.connect(G.out); fg.connect(fsend); fsend.connect(G.bus);
  echo.delayTime.value = Math.min(1.8, th.step * 3); fb.gain.value = 0.3; back.gain.value = 0.45;
  echo.connect(dark); dark.connect(fb); fb.connect(echo); dark.connect(back); back.connect(g);
  return { G: G, key: key, th: th, sc: MODES[th.mode], env: env, g: g, duck: duck, fg: fg, f: { n: 0, k: k, step: th.step / k }, echo: echo, t: t + 0.05, n: 0, ci: -1, cd: 0, deg: Math.round((th.lo + th.hi) / 2) || 0, rest: false, texT: 0, heat: 0 };
}
function mPad(I, t, notes, dur) {
  var c = I.G.ctx, p = PADS[I.th.pad], atk = Math.min(3, dur * 0.4), rel = 3.5, end = t + dur + rel + 0.2;
  var f = mFilter(c, 'lowpass', p.lp, p.q), e = mEnv(c, t, p.v, atk, Math.max(0, dur - atk), rel, I.g), lg = null, i, j, o;
  f.connect(e);
  if (p.sweep) { f.frequency.setValueAtTime(p.lp * 0.3, t); f.frequency.linearRampToValueAtTime(p.lp, t + atk); f.frequency.linearRampToValueAtTime(p.lp * 0.5, t + dur); }
  if (p.vib) { lg = c.createGain(); lg.gain.value = 16; mOsc(c, 'sine', 0.3 + Math.random() * 0.25, t, end).connect(lg); }
  for (i = 0; i < notes.length; i++) for (j = 0; j < p.w.length; j++) {
    o = mOsc(c, p.w[j], mtof(notes[i] + (p.up || 0)), t, end, p.det[j]);
    if (p.sink) o.detune.linearRampToValueAtTime(p.det[j] - 40, end);
    if (lg) lg.connect(o.detune);
    o.connect(f);
  }
}
/* the root and its fifth under everything; the hard shapes sit behind a slowly breathing filter */
function mDrone(I, t, dur) {
  var c = I.G.ctx, w = I.th.drone, soft = w === 'sine' || w === 'triangle', rel = 3.5, end = t + dur + rel + 0.2, lg, o, g5;
  var f = mFilter(c, 'lowpass', soft ? 1800 : 300, soft ? 0.7 : 2), e = mEnv(c, t, soft ? 0.045 : 0.04, 2.5, Math.max(0, dur - 2.5), rel, I.g);
  f.connect(e);
  if (!soft) { lg = c.createGain(); lg.gain.value = 140; mOsc(c, 'sine', 0.06 + Math.random() * 0.05, t, end).connect(lg); lg.connect(f.frequency); }
  o = mOsc(c, w, mtof(I.th.root), t, end, -4); o.connect(f);
  if (I.th.glide) o.detune.linearRampToValueAtTime(-60, end);
  g5 = c.createGain(); g5.gain.value = 0.55; g5.connect(f);
  o = mOsc(c, w, mtof(I.th.root + 7), t, end, 4); o.connect(g5);
  if (I.th.glide) o.detune.linearRampToValueAtTime(-56, end);
}
function mLead(I, t, m) {
  var c = I.G.ctx, k = I.th.lead, f = mtof(m), e, x, i, p, len, end;
  if (STRIKES[k]) {
    var v = k === 'marimba' ? 0.06 : k === 'bell' ? 0.04 : 0.035;
    for (i = 0; i < STRIKES[k].length; i++) { p = STRIKES[k][i]; e = mEnv(c, t, v * p[1], 0.004, 0, p[2], I.g); e.connect(I.echo); mOsc(c, 'sine', f * p[0], t, t + p[2] + 0.1).connect(e); }
  } else if (k === 'twang') {
    x = mFilter(c, 'bandpass', f * 3, 2.5); e = mEnv(c, t, 0.09, 0.003, 0, 0.8, I.g); x.connect(e); e.connect(I.echo);
    mOsc(c, 'sawtooth', f, t, t + 0.9).connect(x);
    e = mEnv(c, t, 0.03, 0.003, 0, 1.1, I.g); mOsc(c, 'triangle', f, t, t + 1.2).connect(e);
  } else if (k === 'drop') {
    e = mEnv(c, t, 0.05, 0.01, 0, 1.3, I.g); e.connect(I.echo);
    x = mOsc(c, 'triangle', f * 1.12, t, t + 1.4); x.frequency.exponentialRampToValueAtTime(f, t + 0.14); x.connect(e);
  } else if (k === 'horn') {
    len = I.th.step * (2 + Math.floor(Math.random() * 3)); end = t + 0.35 + len + 1.6;
    x = mFilter(c, 'lowpass', f * 1.2, 1.2); x.frequency.setValueAtTime(f * 1.2, t); x.frequency.linearRampToValueAtTime(f * 4, t + 0.45); x.frequency.linearRampToValueAtTime(f * 2, t + 0.35 + len);
    e = mEnv(c, t, 0.045, 0.35, len, 1.4, I.g); x.connect(e); e.connect(I.echo);
    mOsc(c, 'sawtooth', f, t, end, -6).connect(x); mOsc(c, 'sawtooth', f, t, end, 6).connect(x);
  } else if (k === 'swell') {
    e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.06, t + 2.4); e.gain.linearRampToValueAtTime(0.0001, t + 2.6);
    e.connect(I.g); e.connect(I.echo);
    mOsc(c, 'sine', f, t, t + 2.7).connect(e); mOsc(c, 'triangle', f / 2, t, t + 2.7, 7).connect(e);
  }
}
/* Lightning Towers: a running figure over the chord that brightens as the fight heats up */
function mArp(I, t) {
  var c = I.G.ctx, n = I.n, pat = [0, 2, 4, 2, 0, 4, 2, 4], m = mNote(I, I.cd + pat[n % 8], 24 + (n % 16 >= 8 ? 12 : 0));
  var x = mFilter(c, 'lowpass', 1500 + 1500 * I.heat, 1.5), e = mEnv(c, t, 0.022 + 0.02 * I.heat, 0.003, 0, 0.16, I.g);
  x.connect(e); e.connect(I.echo); mOsc(c, 'square', mtof(m), t, t + 0.22).connect(x);
}
/* a low beat, with a soft knock on top so small speakers hear it */
function mThump(I, t, vol) {
  var c = I.G.ctx, e = mEnv(c, t, vol, 0.004, 0, 0.4, I.g), o = mOsc(c, 'sine', 100, t, t + 0.5), n = mNoise(I.G, t, t + 0.06), x = mFilter(c, 'bandpass', 900, 1);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.3); o.connect(e);
  n.connect(x); x.connect(mEnv(c, t, vol * 0.25, 0.002, 0, 0.05, I.g));
}
function mTick(I, t, vol) {
  var c = I.G.ctx, n = mNoise(I.G, t, t + 0.06), x = mFilter(c, 'highpass', 6500);
  n.connect(x); x.connect(mEnv(c, t, vol, 0.002, 0, 0.04, I.g));
}
/* ------------------------------------------------------------------ the fight score
   Drums, a low string figure, snare, brass and a high tremolo on a grid of about 0.22 s that divides the theme's beat, so the
   two keep time. It takes the theme's key and its chord of the moment, so they never clash. Heat brings it in layer by layer:
   drums first, the strings from 0.2, snare from 0.45, brass from 0.5, crashes from 0.65, tremolo and rolls from 0.7.
   lvl: its level; room: how much goes to the music's room (the drums stay mostly dry); duck: how far the calm theme steps back */
var FIGHT = { step: 0.22, lvl: 0.55, room: 0.22, duck: 0.5, drum: 'B..b..b.B..b.bb.', ost: [0, 0, 4, 0, 0, 4, 7, 4] };
function mFight(I, t) {
  var h = I.heat, F = I.f, j;
  I.duck.gain.setTargetAtTime(1 - FIGHT.duck * Math.min(1, h * 1.2), t, 0.8);
  if (h < 0.06) { F.n = 0; return; }      /* calm again: the next fight starts its phrase from the top */
  for (j = 0; j < F.k; j++) { mFightStep(I, t + j * F.step, F.n); F.n++; }
}
function mFightStep(I, t, n) {
  var h = I.heat, hh = Math.min(1, h * 1.4), s8 = n % 8, s32 = n % 32, d = FIGHT.drum.charAt(n % 16), st = I.f.step;
  if (d === 'B') mTaiko(I, t, 0.2 * hh, true); else if (d === 'b') mTaiko(I, t, 0.11 * hh, false);
  if (h > 0.2) mOst(I, t, mNote(I, I.cd + FIGHT.ost[s8], 12), h);
  if (h > 0.45 && s8 % 4 === 2) mSnare(I, t, 0.075 * h);
  if (h > 0.7 && s32 >= 28) { mSnare(I, t, 0.025 + 0.012 * (s32 - 28)); mSnare(I, t + st / 2, 0.03 + 0.012 * (s32 - 28)); }      /* a roll into the next phrase */
  if (h > 0.5 && (s8 === 0 || (h > 0.8 && s8 === 3))) mStab(I, t, h, st);
  if (h > 0.7 && s8 === 0) mTrem(I, t, st * 8, h);
  if (h > 0.65 && s32 === 0) mCrash(I, t, 0.05 * h);
}
/* a big drum: a falling low tone, a thud of noise, a knock on top for small speakers */
function mTaiko(I, t, vol, big) {
  var c = I.G.ctx, o = mOsc(c, 'sine', big ? 92 : 120, t, t + 0.7), e = mEnv(c, t, vol, 0.003, 0, big ? 0.6 : 0.35, I.fg), n = mNoise(I.G, t, t + 0.1), x = mFilter(c, 'lowpass', big ? 380 : 600, 1), y = mFilter(c, 'bandpass', 1300, 1.5);
  o.frequency.exponentialRampToValueAtTime(big ? 42 : 60, t + (big ? 0.32 : 0.2)); o.connect(e);
  n.connect(x); x.connect(mEnv(c, t, vol * 0.6, 0.002, 0, 0.09, I.fg));
  n.connect(y); y.connect(mEnv(c, t, vol * 0.18, 0.001, 0, 0.04, I.fg));
}
/* the driving figure: two rough saws a little apart, short, the filter opening as it heats up; a low octave from 0.6 */
function mOst(I, t, m, h) {
  var c = I.G.ctx, f = mtof(m), x = mFilter(c, 'lowpass', 450 + 1900 * h, 3), e = mEnv(c, t, 0.035 + 0.035 * h, 0.004, 0.03, 0.15, I.fg);
  x.connect(e); mOsc(c, 'sawtooth', f, t, t + 0.25, -8).connect(x); mOsc(c, 'sawtooth', f, t, t + 0.25, 8).connect(x);
  if (h > 0.6) mOsc(c, 'sine', f / 2, t, t + 0.25).connect(mEnv(c, t, 0.05 * h, 0.004, 0.03, 0.14, I.fg));
}
function mSnare(I, t, vol, to) {
  var c = I.G.ctx, n = mNoise(I.G, t, t + 0.2), x = mFilter(c, 'bandpass', 2100, 0.8), d = to || I.fg;
  n.connect(x); x.connect(mEnv(c, t, vol, 0.002, 0, 0.15, d));
  mOsc(c, 'triangle', 185, t, t + 0.1).connect(mEnv(c, t, vol * 0.7, 0.002, 0, 0.07, d));
}
/* a brass hit on the chord: bright saws through a filter that snaps open and closes */
function mStab(I, t, h, st) {
  var c = I.G.ctx, len = st * 1.1, i, f, x, e;
  for (i = 0; i < 3; i++) {
    f = mtof(mNote(I, I.cd + i * 2, 24)); x = mFilter(c, 'lowpass', f * 1.5, 1.4);
    x.frequency.setValueAtTime(f * 1.5, t); x.frequency.linearRampToValueAtTime(f * 6, t + 0.04); x.frequency.exponentialRampToValueAtTime(f * 2, t + len + 0.3);
    e = mEnv(c, t, 0.022 * h, 0.015, len, 0.35, I.fg); x.connect(e);
    mOsc(c, 'sawtooth', f, t, t + len + 0.5, -6).connect(x); mOsc(c, 'sawtooth', f, t, t + len + 0.5, 6).connect(x);
  }
}
/* high strings shaking on the chord's fifth for a bar */
function mTrem(I, t, dur, h) {
  var c = I.G.ctx, f = mtof(mNote(I, I.cd + 4, 36)), x = mFilter(c, 'lowpass', 3200, 0.7), e = mEnv(c, t, 0.014 * h, dur * 0.4, dur * 0.4, dur * 0.3, I.fg), tg = c.createGain(), lg = c.createGain(), end = t + dur + 0.2;
  tg.gain.value = 0.5; lg.gain.value = 0.5; mOsc(c, 'sine', 11, t, end).connect(lg); lg.connect(tg.gain);
  x.connect(tg); tg.connect(e);
  mOsc(c, 'sawtooth', f, t, end, -5).connect(x); mOsc(c, 'sawtooth', f, t, end, 5).connect(x);
}
function mCrash(I, t, vol, to) {
  var c = I.G.ctx, n = mNoise(I.G, t, t + 1.8), x = mFilter(c, 'highpass', 4500, 0.7), d = to || I.fg;
  n.connect(x); x.connect(mEnv(c, t, vol, 0.002, 0, 1.6, d));
  mOsc(c, 'sine', 55, t, t + 1.2).connect(mEnv(c, t, vol * 1.6, 0.004, 0, 1, d));
}
/* ------------------------------------------------------------------ the Victory March
   One pass is the eight bar tune over the chords in prog; the second pass adds a harmony a third under it and bells an
   octave over it, then it goes round again. Under it: oom-pah bass on the chord, timpani on each bar, a snare march, crashes. */
function mTuneAt(th) {
  if (!th._at) { var at = {}, s = 0; th.tune.forEach(function (q) { at[s] = q; s += q[1]; }); th._at = at; th._len = s; }
  return th._at;
}
function mTune(I, t, n) {
  var th = I.th, at = mTuneAt(th), s = n % th._len, pass = Math.floor(n / th._len) % 2, s8 = n % 8, bar = Math.floor(s / 8), q = at[s], len;
  if (q && q[0] !== null) {
    len = q[1] * th.step;
    mBrass(I, t, mNote(I, q[0], 24), len * 0.92, 0.05);
    if (pass) { mBrass(I, t, mNote(I, q[0] - 2, 24), len * 0.92, 0.028); mBell(I, t, mNote(I, q[0], 36)); }
  }
  if (s8 === 0 || s8 === 4) mTuba(I, t, mNote(I, I.cd + (s8 ? 4 : 0), 12), th.step * 3);
  if (s8 === 0) mTimp(I, t, mNote(I, I.cd, 12), bar % 4 === 0 ? 0.16 : 0.1);
  if (s8 === 0 || s8 === 2 || s8 === 3 || s8 === 4 || s8 === 6) mSnare(I, t, s8 === 0 || s8 === 4 ? 0.06 : 0.035, I.g);
  if (s8 === 7 && bar % 4 === 3) { mSnare(I, t, 0.04, I.g); mSnare(I, t + th.step / 2, 0.055, I.g); }      /* a roll into each half */
  if (s8 === 0 && bar % 4 === 0) mCrash(I, t, 0.045, I.g);
}
function mBrass(I, t, m, len, vol) {
  var c = I.G.ctx, f = mtof(m), x = mFilter(c, 'lowpass', f * 1.3, 1.1), e = mEnv(c, t, vol, 0.03, Math.max(0, len - 0.03), 0.22, I.g), end = t + len + 0.4;
  x.frequency.setValueAtTime(f * 1.3, t); x.frequency.linearRampToValueAtTime(f * 4.5, t + 0.07); x.frequency.linearRampToValueAtTime(f * 2.6, t + len);
  x.connect(e); e.connect(I.echo);
  mOsc(c, 'sawtooth', f, t, end, -6).connect(x); mOsc(c, 'sawtooth', f, t, end, 6).connect(x);
  mOsc(c, 'triangle', f / 2, t, end).connect(mEnv(c, t, vol * 0.5, 0.03, Math.max(0, len - 0.03), 0.2, I.g));
}
function mBell(I, t, m) {
  var c = I.G.ctx, f = mtof(m), i, p, e;
  for (i = 0; i < STRIKES.bell.length; i++) { p = STRIKES.bell[i]; e = mEnv(c, t, 0.016 * p[1], 0.003, 0, p[2] * 0.6, I.g); mOsc(c, 'sine', f * p[0], t, t + p[2]).connect(e); }
}
function mTuba(I, t, m, len) {
  var c = I.G.ctx, f = mtof(m), x = mFilter(c, 'lowpass', 420, 1), e = mEnv(c, t, 0.085, 0.02, len * 0.5, 0.18, I.g);
  x.connect(e); mOsc(c, 'triangle', f, t, t + len + 0.3).connect(x); mOsc(c, 'sawtooth', f, t, t + len + 0.3).connect(mEnv(c, t, 0.015, 0.02, len * 0.5, 0.15, x));
}
function mTimp(I, t, m, vol) {
  var c = I.G.ctx, f = mtof(m), o = mOsc(c, 'sine', f * 1.04, t, t + 1.1), n = mNoise(I.G, t, t + 0.06), x = mFilter(c, 'lowpass', 900, 1);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.08); o.connect(mEnv(c, t, vol, 0.003, 0, 0.9, I.g));
  n.connect(x); x.connect(mEnv(c, t, vol * 0.35, 0.002, 0, 0.06, I.g));
}
/* the ground's texture: insects on the jungle, drips in the marsh, wind on sand and ice, creaks in ruins, a rumble under ash,
   chimes on the shard plains, bubbles in the spore beds, hulls groaning in the wreck fields, static, and the Rift breathing */
function mTex(I, t) {
  var k = I.env ? MTEX[I.env] : I.th.tex, c = I.G.ctx, r = Math.random, i, j, e, x, o, n, d, f, s;
  if (!k || t < I.texT || r() > TEXP[k]) return;
  if (k === 'chirp' || k === 'bubble' || k === 'stars') {
    n = k === 'stars' ? 2 : 2 + Math.floor(r() * 3);
    for (i = 0; i < n; i++) {
      d = t + i * (k === 'stars' ? 0.35 : 0.06 + r() * 0.06);
      f = k === 'chirp' ? 3000 + r() * 1800 : k === 'bubble' ? 260 + r() * 420 : mtof(mNote(I, Math.floor(r() * 7), 48));
      e = mEnv(c, d, k === 'chirp' ? 0.009 : k === 'bubble' ? 0.02 : 0.007, 0.003, 0, k === 'stars' ? 1.4 : 0.07, I.g);
      o = mOsc(c, 'sine', f, d, d + (k === 'stars' ? 1.5 : 0.12));
      if (k !== 'stars') o.frequency.exponentialRampToValueAtTime(f * (k === 'chirp' ? 1.18 : 1.9), d + 0.06);
      o.connect(e);
    }
    I.texT = t + 1.2;
  } else if (k === 'drip') {
    f = 450 + r() * 500; e = mEnv(c, t, 0.025, 0.002, 0, 0.2, I.g); e.connect(I.echo);
    o = mOsc(c, 'sine', f, t, t + 0.25); o.frequency.exponentialRampToValueAtTime(f * 2.1, t + 0.09); o.connect(e);
    I.texT = t + 0.6;
  } else if (k === 'chime') {
    for (i = 0; i < 3; i++) {
      d = t + i * (0.18 + r() * 0.2); f = mtof(mNote(I, Math.floor(r() * 7), 36));
      for (j = 0; j < 2; j++) { e = mEnv(c, d, j ? 0.004 : 0.012, 0.003, 0, j ? 0.6 : 1.8, I.g); mOsc(c, 'sine', f * (j ? 2.4 : 1), d, d + 2).connect(e); }
    }
    I.texT = t + 2.5;
  } else if (k === 'crackle') {
    n = 6 + Math.floor(r() * 7);
    for (i = 0; i < n; i++) { d = t + r() * 0.5; o = mNoise(I.G, d, d + 0.03); x = mFilter(c, 'highpass', 2500 + r() * 3000); o.connect(x); x.connect(mEnv(c, d, 0.02 + r() * 0.03, 0.001, 0, 0.018, I.g)); }
    I.texT = t + 1.5;
  } else if (k === 'groan') {
    d = 3.2; x = mFilter(c, 'lowpass', 140, 7);
    x.frequency.setValueAtTime(140, t); x.frequency.linearRampToValueAtTime(260, t + 1.4); x.frequency.linearRampToValueAtTime(120, t + d);
    e = mEnv(c, t, 0.06, 1, 0.4, 1.8, I.g); x.connect(e);
    o = mOsc(c, 'sawtooth', 58, t, t + d + 0.2); o.frequency.linearRampToValueAtTime(47, t + d); o.connect(x);
    I.texT = t + 7;
  } else {
    /* the noise beds: from, to, filter Q, level, seconds, share of the time spent rising */
    s = { wind: [380, 900, 1.2, 0.035, 6, 0.4], howl: [700, 1500, 8, 0.03, 6, 0.4], creak: [230, 150, 14, 0.09, 1.8, 0.25], rumble: [70, 120, 0.6, 0.12, 5, 0.35], rift: [300, 1400, 2, 0.04, 3, 0.95] }[k];
    if (!s) return;
    d = s[4]; n = mNoise(I.G, t, t + d + 0.3); x = mFilter(c, k === 'rumble' ? 'lowpass' : 'bandpass', s[0], s[2]);
    x.frequency.setValueAtTime(s[0], t); x.frequency.linearRampToValueAtTime(s[1], t + d * 0.5); x.frequency.linearRampToValueAtTime(k === 'rift' ? s[1] * 1.3 : s[0], t + d);
    if (k === 'rift') { e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(s[3], t + d * s[5]); e.gain.linearRampToValueAtTime(0.0001, t + d); e.connect(I.g); }
    else e = mEnv(c, t, s[3], d * s[5], 0, d * (1 - s[5]), I.g);
    n.connect(x); x.connect(e);
    I.texT = t + d * 1.3;
  }
}
/* one beat of a theme: a new chord when one is due, maybe a lead note, the beat, the ground's texture */
function mStep(I, t) {
  var th = I.th, n = I.n, per = th.bar * th.hold, r = Math.random, mv, k, L;
  if (n % per === 0) {
    I.ci = (I.ci + 1) % th.prog.length; I.cd = th.prog[I.ci];
    mPad(I, t, [mNote(I, I.cd, 12), mNote(I, I.cd + 2, 12), mNote(I, I.cd + 4, 12)], per * th.step);
    if (th.drone) mDrone(I, t, per * th.step);
  }
  if (n % th.bar === 0) I.rest = r() < 0.3;      /* some bars the lead sits out, so the line breathes */
  if (th.lead && !I.rest && r() < th.notes * (n % 4 === 0 ? 2 : n % 2 === 0 ? 1 : 0.35)) {
    mv = [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)]; L = I.sc.length;
    I.deg = Math.max(th.lo, Math.min(th.hi, I.deg + mv));
    if (n % 4 === 0) for (k = 0; k < L; k++) { if (mTone(I, I.deg + k)) { I.deg += k; break; } if (mTone(I, I.deg - k)) { I.deg -= k; break; } }      /* on the beat it lands on the chord */
    mLead(I, t, mNote(I, I.deg, 24));
  }
  if (th.arp) mArp(I, t);
  if (th.tune) mTune(I, t, n);
  if (th.pulse && th.pulse.charAt(n % th.pulse.length) === 'x') mThump(I, t, 0.06 + 0.05 * I.heat);
  mFight(I, t);
  mTex(I, t);
  I.n++;
}
/* how hot the fight is: awake hostiles, up to ten; nothing outside a running drop */
function mHeat() {
  var b = S.b, n = 0, mg = 0, i, u;
  if (S.screen === 'orbit') {      /* the orbital run: hostiles close, the capital ship and lane fire run it hot */
    var o = S.o, on = 0;
    if (!o || o.phase !== 'run') return 0;
    for (i = 0; i < o.units.length; i++) { u = o.units[i]; if (u.side === 1 && u.alive && !u.hidden && u.k !== 'mine' && Math.abs(u.x - o.car.x) < 700) on++; }
    return Math.min(1, on / 10 + (o.cap && o.cap.alive ? 0.4 : 0) + (o.bands.length ? 0.2 : 0));
  }
  if (S.screen !== 'battle' || !b || S.ended || b.phase !== 'fight') return 0;
  for (i = 0; i < b.units.length; i++) { u = b.units[i]; if (u.alive && u.side === 1 && !u.idle) { n++; if (u.mega) mg = 1; } }
  return Math.min(1, n / 10 + mg * 0.5);      /* a Mega awake runs it hot */
}
/* schedules a little ahead of the clock, five times a second */
function mRun() {
  var I = MUS.I;
  if (!I || !AC || AC.state !== 'running' || document.hidden) return;
  var now = AC.currentTime, h = mHeat();
  if (I.t < now) I.t = now + 0.05;      /* after a stall, carry on from now rather than play the backlog at once */
  while (I.t < now + 0.6) { I.heat += (h - I.heat) * 0.12; mStep(I, I.t); I.t += I.th.step; }
}
function mFade(I) {
  var g = I.g.gain, t = I.G.ctx.currentTime, fg = I.fg && I.fg.gain;
  try { g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.exponentialRampToValueAtTime(0.0001, t + 3); } catch (e) {}
  if (fg) try { fg.cancelScheduledValues(t); fg.setValueAtTime(Math.max(0.0001, fg.value), t); fg.exponentialRampToValueAtTime(0.0001, t + 2); } catch (e) {}
  setTimeout(function () { try { I.g.disconnect(); I.echo.disconnect(); if (I.fg) I.fg.disconnect(); } catch (e) {} }, 16000);
}
/* the theme this screen wants: a world's on its briefings, drops and debriefs (a skirmish takes the world of its ground), the sector's elsewhere */
function musicWant() { return S.set.music ? themeHere() : null; }
/* a song picked from the list plays on every screen, over the ground's own texture; follow leaves the pick out */
function themeHere(follow) {
  if (S.screen === 'debrief' && S.report && (S.report.sector || S.report.liberated) && THEMES.triumph) return { key: 'triumph', env: null };
  var z = S.zone, w = null, i, key, onZone = !!z && (S.screen === 'brief' || S.screen === 'orbit' || S.screen === 'battle' || S.screen === 'debrief');
  if (!follow && S.set.song && THEMES[S.set.song]) return { key: S.set.song, env: onZone ? z.env || null : null };
  if (onZone) {
    if (z.wi != null) w = D.WORLDS[z.wi];
    for (i = 0; !w && i < D.WORLDS.length; i++) if (D.WORLDS[i].zones.some(function (q) { return q.id === z.id; })) w = D.WORLDS[i];
    key = w ? w.id : ENVWORLD[z.env];
    if (THEMES[key]) return { key: key, env: z.env || null };
  }
  return { key: 'sector', env: null };
}

/* ------------------------------------------------------------------ songs: the list of themes, to pick one or step through them */
var SONG_ABOUT = {
  sector: 'Warm strings and a slow horn over the hum of the ship',
  verdance: 'Soft marimba under the canopy',
  dustreach: 'A reed drone and a twanging line across the dunes',
  korrin: 'An organ hymn struck on an anvil, over a forge pulse',
  glasmere: 'Bells over glass, high and bright',
  myrrhwood: 'A wavering pad and falling drops',
  ironfall: 'Low brass for a graveyard of ships',
  stormhold: 'A fast arpeggio and a hard pulse under the towers',
  nullreach: 'A sinking swell in a whole tone haze',
  thornfall: 'A low marimba creeping under a wavering pad',
  cinderhold: 'An anvil march over a smoldering organ',
  triumph: 'Brass, drums and bells: a march with a written tune'
};
function songOrder() { return ['sector'].concat(D.WORLDS.map(function (w) { return w.id; }), ['triumph']).filter(function (k, i, a) { return THEMES[k] && a.indexOf(k) === i; }); }
function songPlace(k) { var w = D.WORLDS.filter(function (q) { return q.id === k; })[0]; return w ? w.name : k === 'triumph' ? 'A freed world or the cleared sector' : 'The sector and the ship'; }
/* what plays now, or what would play here with Music on */
function songNow() { return S.set.music && MUS.I ? MUS.I.key : themeHere().key; }
function songsModal() { return songPanel(false); }
function songPanel(pop) {
  var order = songOrder(), now = songNow(), pick = S.set.song && THEMES[S.set.song] ? S.set.song : null, here = themeHere(true).key;
  return '<div class="songs"><h2>Songs</h2>' +
    '<p class="songnow">' + (S.set.music ? 'Now playing <b>' + esc(THEMES[now].name) + '</b>, ' + esc(songPlace(now)) + '. ' : 'Music is off. Pick a song to switch it on. ') +
    (pick ? 'Picked: it plays on every screen until you choose Follow the world.' : 'Following the world: each world plays its own theme.') + '</p>' +
    '<div class="songbar"><button data-act="songprev" class="sm" title="Previous song ([)">&lsaquo; Previous</button><button data-act="songnext" class="sm" title="Next song (])">Next &rsaquo;</button>' +
    '<button data-act="songfollow" class="sm' + (pick ? ' ghost' : ' on') + '" title="Each world plays its own theme">Follow the world</button>' +
    '<button data-act="songmute" class="sm ghost">Music: ' + (S.set.music ? 'on' : 'off') + '</button>' + (pop ? '<button data-act="songlist" class="sm ghost">Close</button>' : '') + '</div>' +
    '<div class="songlist">' + order.map(function (k, i) {
      var tags = [];
      if (S.set.music && k === now) tags.push('Playing');
      if (k === pick) tags.push('Picked');
      else if (!pick && k === here) tags.push('This screen');
      return '<button data-act="song" data-k="' + k + '" class="songrow' + (k === now ? ' on' : '') + '"><span class="snum">' + (i + 1) + '</span>' +
        '<span class="sbody"><b>' + esc(THEMES[k].name) + '</b><small>' + esc(songPlace(k)) + ': ' + esc(SONG_ABOUT[k] || '') + '</small></span><span class="stag">' + tags.join(', ') + '</span></button>';
    }).join('') + '</div>' +
    '<p class="dim">[ and ] step through the songs on any screen. Every song is built on the spot as you listen, so none of them ends. In a fight the fight score comes in over the song in its key: drums first, then strings, snare and brass as the fight heats up.</p></div>';
}
/* redraws whatever shows the songs, keeping the list where it was scrolled */
function songRefresh() {
  var l = document.querySelector('.songlist'), st = l ? l.scrollTop : 0, p = $('#songpop');
  if (S.screen === 'battle' || S.screen === 'orbit') { if (p && !p.hidden) p.innerHTML = songPanel(true); songUi(); }
  else draw();
  l = document.querySelector('.songlist'); if (l) l.scrollTop = st;
}
function songScroll() { var on = document.querySelector('.songlist .songrow.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' }); }
/* picking a song is asking to hear it, so it switches Music on */
function songPick(k) {
  if (!THEMES[k]) return;
  var was = S.set.music;
  S.set.song = k; S.set.music = true; MUS.gest = true; saveSet(); musicSync(); songRefresh(); songScroll();
  toast((was ? '' : 'Music on. ') + 'Now playing ' + THEMES[k].name + ', on every screen until Follow the world.', 3200);
}
function songStep(dir) { var o = songOrder(), i = o.indexOf(songNow()); songPick(o[((i < 0 ? 0 : i) + dir + o.length) % o.length]); }
/* the drop's top bar shows the song playing */
function songUi() {
  var el = $('#bsong'), s;
  if (!el) return;
  s = S.set.music ? THEMES[songNow()].name : 'Music off';
  if (el.getAttribute('data-s') !== s) { el.setAttribute('data-s', s); el.innerHTML = '&#9835; <span class="sname">' + esc(s) + '</span>'; }
}
/* called on every screen draw: starts, keeps or crossfades the theme */
function musicSync() {
  var w = musicWant(), c;
  if (!w) { if (MUS.I) mFade(MUS.I); MUS.I = null; if (MUS.timer) { clearInterval(MUS.timer); MUS.timer = 0; } return; }
  if (!MUS.gest) return;      /* a browser lets audio start only after a tap or a key */
  try { c = audioUp(); } catch (e) { return; }
  if (!MUS.G || MUS.G.ctx !== c) MUS.G = musicGraph(c, MIX.bus);
  if (!MUS.timer) MUS.timer = setInterval(mRun, 200);
  if (MUS.I && MUS.I.key === w.key) { MUS.I.env = w.env; return; }
  if (MUS.I) mFade(MUS.I);
  MUS.I = mInst(MUS.G, w.key, w.env, c.currentTime);
  mRun();
}
/* renders every theme offline without playing it, calm and then at full heat on its own ground, and measures it:
   peak and loudness after the fade-in, the quietest second (a gap would show), and the share under 150 Hz */
function musicCheck(secs) {
  var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext, len = secs || 20, jobs = [];
  Object.keys(THEMES).forEach(function (k) {
    var env = null;
    Object.keys(ENVWORLD).forEach(function (e) { if (!env && ENVWORLD[e] === k) env = e; });
    jobs.push([k, null, 0], [k, env, 1]);
  });
  return Promise.all(jobs.map(function (q) {
    var ctx = new OAC(2, 44100 * len, 44100), M = mixer(ctx), G = musicGraph(ctx, M.bus), I = mInst(G, q[0], q[1], 0);
    I.heat = q[2];
    while (I.t < len) { mStep(I, I.t); I.t += I.th.step; }
    return ctx.startRendering().then(function (buf) {
      var d = buf.getChannelData(0), from = 44100 * 5, pk = 0, sq = 0, lq = 0, lp = 0, bad = 0, win = 0, low = 1, i, v;
      for (i = from; i < d.length; i++) {
        v = d[i]; if (v !== v) { bad++; continue; }
        lp += 0.021 * (v - lp); lq += lp * lp; sq += v * v; win += v * v;
        if (Math.abs(v) > pk) pk = Math.abs(v);
        if ((i - from) % 44100 === 44099) { low = Math.min(low, Math.sqrt(win / 44100)); win = 0; }
      }
      return { theme: q[0], ground: q[1], heat: q[2], peak: +pk.toFixed(3), rms: +Math.sqrt(sq / (d.length - from)).toFixed(4), quietest: +low.toFixed(4), sub: sq ? +(lq / sq).toFixed(2) : 0, nan: bad };
    });
  }));
}

/* ------------------------------------------------------------------ matchup hints */
var hints = Game.hints;   /* lives with the campaign rules so the advice builder can use it too */

/* ------------------------------------------------------------------ views */
var VIEW = {};

function whenText(at) { try { return new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
/* one save slot on the title screen: what is in it, and what can be done with it */
function slotCard(n, p, latest, any) {
  var h = '<div class="slot' + (p ? '' : ' empty') + '"><div class="slh"><b>Slot ' + n + '</b>' + (p && p.name ? '<span>' + esc(p.name) + '</span>' : '') + '</div>';
  if (!p) return h + '<div class="sls">Empty</div><div class="slb"><button data-act="new" data-n="' + n + '" class="' + (any ? 'sm' : 'big') + '">New campaign</button></div></div>';
  var sum = (p.tour > 1 ? Game.tourName(p.tour) + ', ' : '') + (p.won ? 'every world clear' : p.world) + ', day ' + p.day + '. ' + count(p.troopers, 'trooper') + ', ' + p.rq + ' RQ.';
  h += '<div class="sls">' + sum.charAt(0).toUpperCase() + sum.slice(1) + (p.at ? ' Saved ' + esc(whenText(p.at)) + '.' : '') + '</div>';
  if (S.naming === n) h += '<div class="slname"><input id="slotname" maxlength="30" value="' + esc(p.name) + '" placeholder="A name for this campaign" aria-label="Name for slot ' + n + '">' +
    '<button data-act="slotnameok" data-n="' + n + '" class="sm">Save the name</button><button data-act="slotnameno" class="ghost sm">Cancel</button></div>';
  return h + '<div class="slb"><button data-act="continue" data-n="' + n + '" class="' + (n === latest ? 'big' : '') + '">Continue</button>' +
    '<button data-act="slotname" data-n="' + n + '" class="ghost sm">Name</button>' +
    '<button data-act="slotcopy" data-n="' + n + '" class="ghost sm" title="Copy this campaign into the first empty slot">Copy</button>' +
    (S.dl === null ? '' : '<button data-act="slotfile" data-n="' + n + '" class="ghost sm" title="Save this campaign as a file that can be read back in">Write to a file</button>') +
    '<button data-act="new" data-n="' + n + '" class="ghost sm" title="Start again in this slot">New campaign here</button>' +
    '<button data-act="slotdel" data-n="' + n + '" class="danger sm">Erase</button></div></div>';
}
VIEW.title = function () {
  var ps = [], latest = 0, best = -1, n, p;
  for (n = 1; n <= Game.SLOTS; n++) { p = Game.peek(store, n); ps.push(p); if (p && p.at > best) { best = p.at; latest = n; } }
  var any = ps.some(Boolean);
  return '<div class="title">' +
    '<div class="logo">STEEL<b>FALL</b></div><div class="tagline">Orbital Drop Command</div>' +
    '<p class="pitch">Pick who rides the pod. Pick where it lands. The fight is theirs. The sky is yours.</p>' +
    '<div class="slots">' + ps.map(function (q, i) { return slotCard(i + 1, q, latest, any); }).join('') + '</div>' +
    '<div class="menu">' +
    '<button data-act="skirmish">Skirmish<small>Any world, any weather, a veteran company</small></button>' +
    '<button data-act="readfile">Read in a save file<small>Into the first empty slot</small></button>' +
    '<button data-act="how">How to play</button>' +
    '<button data-act="sound">Sound: ' + (S.set.sound ? 'on' : 'off') + '</button>' +
    '<button data-act="music">Music: ' + (S.set.music ? 'on' : 'off') + '<small>A theme for the sector and one for every world</small></button>' +
    '<button data-act="songs">Songs<small>Pick one to play everywhere, or let each world play its own</small></button>' +
    '<button data-act="autoorbit">Auto orbit: ' + (S.set.autoorbit ? 'on' : 'off') + '<small>The crew flies the orbital run; take the helm any time</small></button>' +
    '<button data-act="autodrop">Auto drop: ' + (S.set.autodrop ? 'on' : 'off') + '<small>Pods land on the suggested zones without asking</small></button>' +
    '<button data-act="autopush">Auto push: ' + (S.set.autopush ? 'on' : 'off') + '<small>Cleared zones push into new ground without asking</small></button>' +
    '</div><input type="file" id="impfile" accept=".json,application/json" hidden></div>';
};

function header() {
  var G = S.G;
  function tab(k, n) { return '<button data-act="tab" data-k="' + k + '" class="tab' + (S.tab === k ? ' on' : '') + '">' + n + (k === 'barracks' && G.roster.some(function (t) { return Game.waiting(t).any; }) ? ' <i class="badge" title="Attribute points or feats to choose">' + G.roster.filter(function (t) { return Game.waiting(t).any; }).length + '</i>' : '') + (k === 'sector' && G.event && S.tab !== 'sector' ? ' <i class="badge" title="Something is happening on the ship">!</i>' : '') + '</button>'; }
  return '<header class="bar"><div class="brand">STEEL<b>FALL</b></div>' +
    '<div class="stats">' + (Game.tourOf(G) > 1 ? '<span title="Every zone is ' + Game.tourAdd(Game.tourOf(G)) + ' tiers harder than on the first tour, and half that past tier ' + T.tourSoft + '">Tour <b>' + Game.tourOf(G) + '</b></span>' : '') + '<span>Day <b>' + G.day + '</b></span><span class="rq"><b>' + G.rq + '</b> RQ</span><span title="Every lost drop and every day spent waiting adds threat, up to ' + T.threatMax + '. More threat means more hostiles in every zone. After ' + T.easeAt + ' lost drops in a row the enemy eases off and it falls again.">Threat <b>' + G.threat + '</b></span></div>' +
    '<nav>' + tab('sector', 'Sector') + tab('barracks', 'Barracks') + tab('armory', 'Armory') + tab('records', 'Records') + '<button data-act="songs" class="ghost" title="Pick a song, or step through them with [ and ]">Songs</button><button data-act="title" class="ghost">Menu</button></nav></header>';
}

function wxLine(k) { var w = D.WEATHER[k]; return '<div class="zwx wx-' + k + '"><i class="dot"></i><b>' + w.name + '</b><small>' + w.text + '</small></div>'; }

/* any zone still open on this tour */
function openLeft(G) { return D.WORLDS.some(function (w, wi) { return w.zones.some(function (z, zi) { return Game.zoneState(G, wi, zi) === 'open'; }); }); }
/* on a later tour: which one, how much harder, and the tours already won */
function tourLine(G) {
  var n = Game.tourOf(G);
  if (n < 2) return '';
  return '<div class="tourline"><b>' + Game.tourName(n) + '.</b> Every zone is ' + Game.tourAdd(n) + ' tiers harder than on the first tour, and pays for it. ' +
    (G.tours || []).map(function (r) { return Game.tourName(r.n) + ' won on day ' + r.day + ': ' + count(r.drops, 'drop') + ', ' + count(r.kia, 'trooper') + ' lost.'; }).join(' ') + '</div>';
}
/* every world clear: the numbers for this tour, and the way into the next */
function victory(G) {
  var n = Game.tourOf(G), s = Game.tourStats(G), next = Game.tourName(n + 1).toLowerCase();
  return '<div class="victory"><b>The sector is yours.</b> ' + (n > 1 ? 'The ' + Game.tourName(n).toLowerCase() + ' is won. ' : '') + 'Every world is clear. ' +
    count(s.drops, 'drop') + ', ' + s.kills + ' hostiles destroyed, ' + count(s.kia, 'trooper') + ' lost' + (n > 1 ? ' on this tour' : '') + '.' + (openLeft(G) ? ' Open zones remain if the company wants more.' : '') +
    '<div class="tourrow"><button data-act="tour" class="big">Begin the ' + next + '</button><span>Back to Verdance with this company. Everyone keeps their level, attributes, feats, rank, commission, augments and friendships, and the ship keeps its requisition, fittings, call-ins and augment shelf. ' +
    'Every zone is ' + Game.tourAdd(n + 1) + ' tiers harder than on the first tour, and pays for it. Threat starts at 0, and recruits come ' + 3 * n + ' levels higher than on the first tour. ' +
    'To keep this campaign as it is now, copy its slot on the title screen first.</span></div></div>';
}

/* how hostiles change on this world, and what their faction has adapted to */
function evoLine(G, w) {
  var fk = w.faction, ad = Game.adaptOf(G, fk), E = D.EVOLVE[fk];
  return '<p class="evoline"><b>Evolving.</b> Hostiles left alive evolve into tougher, harder hitting forms, and each one ' + E.text + '.' + (w.evo > 1 ? ' Here, near the Rift, they change ' + Math.round((w.evo - 1) * 100) + '% faster and the ' + D.FACTIONS[fk].units[D.FACTIONS[fk].boss].name + ' arrives already evolved.' : '') +
    (ad ? ' <b class="warn">Adapted to ' + dtName(ad.t).toLowerCase() + ':</b> ' + Math.round(ad.cut * 100) + '% less ' + dtName(ad.t).toLowerCase() + ' damage until another type takes the lead.' : '') + '</p>';
}
function dtName(k) { return D.DTYPE_NAME[k] || k; }

/* ---- forward operating bases on the Sector screen ---- */
/* the base on the selected world: build or raise it, what it pays and brings, and the world's people */
function fobBox(G, wi, locked) {
  if (G.skirmish) return '';
  var w = D.WORLDS[wi], f = Game.fobInfo(G, wi), lv = Game.fobLvl(G, wi), nx = D.FOB.levels[lv], loc = w.locals;
  if (locked && !f) return '';
  var h = '<div class="fob"><h3>Forward operating base' + (f ? ': ' + f.name : '') + '</h3>';
  if (f) {
    var b = G.fob[wi], n = Game.fobCount(G);
    h += '<p>' + esc(f.text) + ' It pays <b>' + Game.fobPay(G, wi) + ' RQ a day</b>' + (Game.fobPay(G, wi) > f.rq ? ', with trade,' : '') + ' and has paid ' + (b.paid || 0) + ' RQ since day ' + b.day + '. ' +
      'Drops on ' + w.name + ' start with <b>' + f.cp + ' more command points</b>' + (G.fobFly ? '; the orbital run is set to be flown anyway (the briefing switches it).' : ' and launch from here, with no orbital run.') +
      (n > 1 ? ' All ' + n + ' bases pay ' + Game.fobIncome(G) + ' RQ a day.' : '') + '</p>';
  } else h += '<p>None yet. A base pays requisition every day, gives every drop on ' + w.name + ' more command points at the start, and launches those drops from the ground, so no orbital run is needed. ' +
    (loc ? 'It also lets the company win over ' + esc(loc.who) + '.' : 'Nobody is left on ' + w.name + ' to win over.') + '</p>';
  if (nx) {
    var why = Game.fobWhy(G, wi), cost = Game.fobCost(G, wi);
    h += '<div class="fobrow"><button data-act="fob" data-i="' + wi + '"' + (why ? ' class="off"' : '') + ' title="' + esc(nx.text) + '">' + (lv ? 'Raise it to a ' : 'Build an ') + nx.name + ', ' + cost + ' RQ</button>' +
      '<span>' + (why && why !== 'Not enough requisition' ? '<b class="warn">' + esc(why) + '.</b> ' : '') + nx.name + ': ' + nx.rq + ' RQ a day, ' + nx.cp + ' more command points' + (nx.heal ? ', a field hospital (the wounded heal a day sooner)' : '') + (nx.gun ? ', a gun team with a sentry gun where the squad lands' : '') + '.' + (Game.fobCount(G) - (lv ? 1 : 0) > 0 ? ' Every other base standing adds ' + Math.round(D.FOB.grow * 100) + '% to the cost.' : '') + '</span></div>';
  }
  if (loc) {
    h += '<div class="locals"><p><b>' + esc(loc.name) + '.</b> ' + esc(loc.text) + '</p>';
    if (f) {
      var g = Game.goodOf(G, wi), ti = Game.goodTier(G, wi), nq = D.FOB.tiers[ti + 1], aw = Game.fobAidWhy(G, wi);
      h += '<div class="gbar" title="Goodwill ' + g + ' of ' + D.FOB.max + '"><i style="width:' + Math.round(g / D.FOB.max * 100) + '%"></i>' +
        D.FOB.tiers.slice(1).map(function (q) { return '<s style="left:' + Math.round(q.at / D.FOB.max * 100) + '%" class="' + (g >= q.at ? 'got' : '') + '"><em>' + q.name + '</em></s>'; }).join('') + '</div>' +
        '<p>Goodwill <b>' + g + '</b> of ' + D.FOB.max + ': <b class="gt' + ti + '">' + D.FOB.tiers[ti].name + '</b>. ' +
        D.FOB.tiers.slice(1, ti + 1).map(function (q, i) { return esc(Game.goodPerk(wi, i + 1)); }).join(' ') + (ti ? ' ' : esc(Game.goodPerk(wi, 0)) + ' ') +
        (nq ? '<span class="dim">' + nq.name + ' at ' + nq.at + '. ' + esc(Game.goodPerk(wi, ti + 1)) + '</span>' : '') + '</p>' +
        '<p class="dim">It grows ' + f.good + ' a day with the ' + f.name + ', ' + D.FOB.win + ' for every won drop on ' + w.name + ' and ' + D.FOB.freed + ' more when the world is freed; a lost drop here costs ' + D.FOB.loss + '.</p>' +
        '<div class="fobrow"><button data-act="fobaid" data-i="' + wi + '" class="ghost' + (aw ? ' off' : '') + '">Send aid, ' + D.FOB.aidCost + ' RQ</button><span>' + (aw && aw !== 'Not enough requisition' ? esc(aw) + '. ' : '') + 'Food, medicine and engineers: +' + D.FOB.aidGood + ' goodwill, once a day.</span></div>';
    } else h += '<p class="dim">Build a base here to start winning them over: as they warm to the company they trade, scout, volunteer and in the end fight beside the squad.</p>';
    h += '</div>';
  }
  return h + '</div>';
}
/* the base in the briefing: how the drop goes in and what the base brings */
function fobBrief(G, z) {
  var s = Game.fobSpec(G, z);
  if (!s) return '';
  var f = Game.fobInfo(G, s.wi);
  return '<div class="irow"><b class="good">Base</b><span>' + (s.launch ? 'The drop launches from the ' + s.base + ' on ' + s.world + ': no orbital run. ' : Game.hostileGround(G, z) && G.fobFly ? 'The carrier flies the orbital run first, though a base stands here. ' : '') +
    'The ' + s.base + ' gives ' + s.cp + ' more command points at the start' + (s.gun ? ', and its gun team sets up a sentry gun beside the pod' : '') + '.' + (f.heal ? ' Field hospital: the wounded heal a day sooner.' : '') +
    (s.wake ? ' Local scouts: the camps wake ' + s.wake + ' seconds later.' : '') + (s.militia ? ' ' + D.MILITIA_TEAM.length + ' militia fighters land with the squad and hold the landing zone for ' + D.FOB.militiaLife + ' seconds.' : '') + '</span></div>';
}
/* the base in the debrief: how the drop went in, the locals, and what the bases paid today */
function fobLine(r) {
  var s = '', u = r.fobUsed, gd = r.good, fd = r.fob;
  if (u && u.launch) s += 'Launched from the ' + esc(u.base) + ' on ' + esc(u.world) + '. ';
  if (u && u.militia) s += 'The local militia fought beside the squad. ';
  if (gd) s += esc(D.WORLDS[gd.wi].locals.name) + ': ' + (gd.n > 0 ? '+' : '') + gd.n + ' goodwill for the drop, ' + Game.goodOf(S.G, gd.wi) + ' of ' + D.FOB.max + ' after the day' +
    (gd.tier > gd.was ? '. <b class="good">' + D.FOB.tiers[gd.tier].name + ' now.</b> ' + esc(Game.goodPerk(gd.wi, gd.tier)) : gd.tier < gd.was ? ', <b class="warn">down to ' + D.FOB.tiers[gd.tier].name + '</b>.' : '.') + ' ';
  if (fd) s += (fd.n > 1 ? 'The ' + fd.n + ' bases paid ' : 'The base paid ') + '<b>+' + fd.rq + ' RQ</b> today.' + fobUps(fd);
  return s ? '<p class="fobline">' + s + '</p>' : '';
}
function fobUps(fd) { return fd.ups.map(function (m) { return ' ' + esc(D.WORLDS[m.wi].locals.name) + ' are ' + D.FOB.tiers[m.tier].name + ' now.'; }).join(''); }
/* the logs recovered from this world's zones, and what came after it was freed */
function logsBox(G, w) {
  var logs = G.logs || {}, got = w.zones.filter(function (z) { return logs[z.id]; }), last = w.zones[w.zones.length - 1];
  return '<div class="logs"><h3>Recovered logs <small>' + got.length + ' of ' + w.zones.length + '</small></h3>' +
    (got.length ? got.map(function (z) { return '<p><b>' + esc(z.name) + '.</b> ' + esc(z.log) + '</p>'; }).join('') : '<p class="dim">Win a zone here to recover its log.</p>') +
    (logs[last.id] ? '<p class="epi"><b>After the liberation.</b> ' + esc(w.epilogue) + '</p>' : '') + '</div>';
}

/* a world's endless drop: waves for experience and requisition, without touching threat or the zones */
function endlessCard(G, wi, locked) {
  if (locked) return '';
  var z = Game.endlessZone(G, wi), best = Game.endlessBest(G, z);
  return '<div class="endless" style="--hue:' + D.WORLDS[wi].hue + '"><div><div class="zt"><span>' + D.TYPES.endless.name + '</span><span class="tier">From tier ' + Game.tier(G, z) + '</span></div>' +
    '<h3>' + esc(z.name) + '</h3><p>' + D.TYPES.endless.text + ' Every wave beaten banks ' + Game.reward(G, z) + ' RQ on the spot, more as the waves climb a tier, and the squad keeps it even if overrun. ' + (best ? 'Best here: ' + count(best, 'wave') + '.' : 'Not tried yet.') + ' Threat and the zones stay as they are.</p></div>' +
    '<button data-act="endless" class="big">Plan the drop</button></div>';
}

function sectorTab() {
  var G = S.G, h = eventCard(G) + streakRow(G) + boonRow(G) + levelRow(G) + tourLine(G) + '<div class="worlds">';
  D.WORLDS.forEach(function (w, wi) {
    var locked = wi > G.world, n = Game.clearedIn(G, wi);
    h += '<button class="world' + (wi === S.world ? ' on' : '') + (locked ? ' locked' : '') + '" data-act="world" data-i="' + wi + '" style="--hue:' + w.hue + '">' +
      '<span class="planet"></span><span class="wn">' + w.name + '</span><span class="wf">' + D.FACTIONS[w.faction].short + '</span>' +
      '<span class="wp">' + (locked ? 'Locked' : n + ' of ' + w.zones.length + ' cleared') + '</span>' +
      (Game.fobOf(G, wi) ? '<span class="wfob" title="' + Game.fobPay(G, wi) + ' RQ a day">' + D.FOB.levels[Game.fobLvl(G, wi) - 1].name + (w.locals ? ', ' + D.FOB.tiers[Game.goodTier(G, wi)].name.toLowerCase() : '') + '</span>' : '') + '</button>';
  });
  h += '</div>';
  var w = D.WORLDS[S.world], fac = D.FACTIONS[w.faction], locked = S.world > G.world;
  if (G.won) h += victory(G);
  if (G.opened) h += '<div class="tourline"><b>The sector is bigger now.</b> ' + (G.opened === D.WORLDS[D.WORLDS.length - 2].name ?
    'Two signals past the sector edge have been traced: the Overgrowth on Thornfall and the Ashen Legion on Cinderhold. <b>' + esc(G.opened) + '</b> is in reach; the next tour opens again when Cinderhold is free.' :
    'The record taken from the Eidolon names four worlds past Glasmere, closer to the First Rift. <b>' + esc(G.opened) + '</b> is in reach; the next tour opens again when ' + D.WORLDS[D.WORLDS.length - 1].name + ' is free.') + '</div>';
  h += '<div class="worldinfo"><h2>' + w.name + '</h2><p>' + w.text + '</p>' + (locked ? '<p class="dim">Reach ' + w.name + ' to learn its story.</p>' : '<p class="story">' + w.story + '</p>') +
    '<p><b style="color:' + fac.color + '">' + fac.name + '.</b> ' + fac.text + ' ' + fac.tips + '</p>' + (locked ? '' : evoLine(G, w)) + fobBox(G, S.world, locked) + '</div>';
  h += '<div class="zones">';
  w.zones.forEach(function (z, zi) {
    var st = locked ? 'locked' : Game.zoneState(G, S.world, zi);
    h += '<div class="zone st-' + st + '"><div class="zt"><span>' + D.TYPES[z.type].name + '</span><span class="tier">Tier ' + Game.tier(G, z) + '</span></div>' +
      '<h3>' + esc(z.name) + '</h3><div class="zenv">' + D.ENVS[z.env].name + '</div>' + (locked ? '' : '<p class="zbrief">' + esc(z.brief) + '</p>');
    var nf = Game.failsAt(G, z);
    if (st === 'open') h += wxLine(G.weather[z.id]) + (nf ? '<div class="zfail">' + (G.last && G.last[z.id] ? count(nf, 'failed drop') + '. ' : '') + 'Fleet aid ready</div>' : '') +
      '<div class="zr">Reward <b>' + Game.reward(G, z) + ' RQ</b></div>' +
      '<button data-act="plan" data-z="' + zi + '">Plan the drop</button><button data-act="ways" data-z="' + zi + '" class="ghost sm">Ways to win</button>';
    else if (st === 'done') h += wxLine(G.weather[z.id]) + '<div class="zr"><span class="zdone">Cleared</span> Redo for experience, <b>' + Game.replayPay(G, z) + ' RQ</b></div>' +
      '<button data-act="plan" data-z="' + zi + '" class="ghost" title="The troopers earn full experience. Half pay, and threat, the losing streak and the zones stay as they are.">Redo the drop</button>';
    else h += '<div class="zlock">' + (locked ? 'Clear the world before it first' : 'Clear ' + z.after + ' zones here first') + '</div>';
    h += '</div>';
  });
  h += '</div>' + (locked ? '' : logsBox(G, w)) + endlessCard(G, S.world, locked) + '<div class="waitrow"><button data-act="wait" class="ghost">Wait a day</button><span>New weather everywhere and the wounded heal a day' + (Game.freeWait(G) ? '. On a losing streak this adds no threat while anyone is wounded.' : G.threat >= T.threatMax ? '. Threat is as high as it goes.' : ', but the enemy digs in: threat +1.') + '</span></div>';
  h += '<div class="waitrow"><button data-act="calm" class="ghost' + (G.threat > 0 && G.rq < T.calmCost ? ' off' : '') + '">Decoy raid, ' + T.calmCost + ' RQ</button><span>Draws the enemy off and cuts threat by ' + T.calmBy + '. Threat is ' + G.threat + ' now; every point adds hostiles to every zone.</span></div>';
  h += '<div class="waitrow diffrow"><span class="dl2">Difficulty</span>' + D.DIFF_ORDER.map(function (k) {
    return '<button data-act="diff" data-v="' + k + '" class="pick' + ((G.diff || 'normal') === k ? ' on' : '') + '">' + D.DIFF[k].name + '</button>';
  }).join('') + '<span>' + D.DIFF[G.diff || 'normal'].text + ' Change it whenever you like.</span></div>';
  return h;
}

var STAR = '<i class="star" title="Officer: can carry augments">&#9733;</i>';
function augChips(t) {
  if (!t.aug || !t.aug.length) return '';
  return '<div class="augrow">' + t.aug.slice(0, Game.augSlots(t)).map(function (k) {
    var a = D.AUGMENTS[k];
    return a ? '<span class="aug" style="--ac:' + a.color + '" title="' + esc(a.text) + '">' + a.name + '</span>' : '';
  }).join('') + '</div>';
}

/* personality and background on one line, the detail in the tooltip */
function whoLine(t) {
  var p = D.PERS[t.pers], k = D.BACKS[t.back];
  return '<div class="who"><b title="' + esc(p.up + ' ' + p.down) + '">' + p.name + '</b>, <span title="' + esc(k.text) + '">' + k.name.toLowerCase() + '</span>' + (t.grief > 0 ? ' <span class="tag bad">Grieving</span>' : '') + '</div>';
}
function attrRow(t) {
  var base = D.CLASS_ATTR[t.cls];
  return '<div class="attrs" title="Green is above the usual for the class, red is below">' + D.ATTR_LIST.map(function (k) {
    var v = t.attr[k]; return '<span class="' + (v > base[k] ? 'up' : v < base[k] ? 'dn' : '') + '"><i>' + D.ATTR[k].code + '</i>' + v + '</span>';
  }).join('') + '</div>';
}
/* the button that opens the sheet, lit when there is something to choose */
function sheetBtn(t) {
  var w = Game.waiting(t), say = [];
  if (w.pts) say.push(count(w.pts, 'point'));
  if (w.feats) say.push(count(w.feats, 'feat'));
  return '<button data-act="sheet" data-id="' + t.id + '" class="sm' + (w.any ? ' hot' : '') + '">' + (w.any ? 'Level up: ' + say.join(', ') : 'Character sheet') + '</button>';
}
function eventCard(G) {
  var d = G.eventDone, v = G.event && Game.eventView(G);
  if (v) {
    var h = '<section class="event"><div class="zt"><span>On the ship</span><span class="tier">Day ' + G.day + '</span></div><h2>' + v.name + '</h2><p class="etext">' + esc(v.text) + '</p>' +
      '<div class="ecast">' + [v.cast.a, v.cast.b].filter(function (t) { return v.text.indexOf(Game.nameOf(t)) >= 0; }).map(function (t) { return '<button data-act="sheet" data-id="' + t.id + '" class="sm ghost">' + chip(t.cls) + ' ' + esc(t.name) + ', ' + D.PERS[t.pers].name + '</button>'; }).join('') + '</div>';
    v.choices.forEach(function (c) {
      var key = G.day + '|' + G.event.k + '|' + c.i, sel = null;
      if (c.who) { sel = c.who.filter(function (q) { return q.t.id === (S.evWho || {})[key]; })[0] || c.who[0]; }
      h += '<div class="echoice"><div class="eh"><b>' + esc(c.label) + '</b>' + (c.cost ? '<span class="ecost">' + c.cost + ' RQ</span>' : '') +
        (sel ? '<span class="eodds ' + (sel.p >= 0.65 ? 'ok' : sel.p >= 0.4 ? 'warn' : 'bad') + '" title="' + esc(sel.why) + '">' + Math.round(sel.p * 100) + '%</span>' : '<span class="eodds ok">Certain</span>') +
        '<button data-act="decide" data-i="' + c.i + '" data-id="' + (sel ? sel.t.id : 0) + '" class="sm' + (c.poor ? ' off' : '') + '">Choose</button></div>';
      if (c.pick) h += '<div class="ewho">' + c.who.map(function (q) { return '<button data-act="evwho" data-key="' + key + '" data-id="' + q.t.id + '" class="sm pick' + (q.t.id === sel.t.id ? ' on' : '') + '" title="' + esc(q.why) + '">' + chip(q.t.cls) + ' ' + esc(q.t.name) + ' ' + Math.round(q.p * 100) + '%</button>'; }).join('') + '</div>';
      h += sel ? '<p class="ewhy">' + esc(Game.nameOf(sel.t)) + ': ' + esc(sel.why) + '</p><p><span class="ok">Success:</span> ' + esc(Game.fxText(G, c.good.fx, v.cast, sel.t)) + '. <span class="bad">Failure:</span> ' + esc(Game.fxText(G, c.bad.fx, v.cast, sel.t)) + '.</p>' : '<p>' + esc(c.sure.charAt(0).toUpperCase() + c.sure.slice(1)) + '.</p>';
      h += '</div>';
    });
    return h + '<p class="dim">This passes if you leave it and drop, or wait a day.</p></section>';
  }
  if (d) return '<section class="event done ' + (d.sure ? '' : d.good ? 'good' : 'bad') + '"><div class="zt"><span>' + d.name + '</span><span class="' + (d.sure ? 'dim' : d.good ? 'ok' : 'bad') + '">' + (d.sure ? 'Done' : d.good ? 'Success' : 'Failure') + (d.sure ? '' : ' at ' + Math.round(d.p * 100) + '%') + '</span></div><p class="etext">' + esc(d.text) + '</p><p class="elines">' + d.lines.map(function (x) { return esc(x.charAt(0).toUpperCase() + x.slice(1)) + (/[.]$/.test(x) ? '' : '.'); }).join(' ') + '</p><button data-act="evclose" class="sm">Carry on</button></section>';
  return '';
}
/* an event on the ship still open when a drop is planned comes up first: answer it, or drop and let it pass */
function evKey(G) { return G.event ? G.day + '|' + G.event.k : ''; }
function eventGate(go) {
  var G = S.G;
  if (!G || G.skirmish || !G.event || S.evOk === evKey(G)) return false;
  S.evGo = go;
  S.modal = function () {
    if (G.event) return '<h2>Before you drop</h2><p>Something on the ship is still waiting for an answer. If the squad drops now, it passes unanswered.</p>' + eventCard(G) +
      '<div class="evgate"><button data-act="evgo" class="big">Drop and let it pass</button></div>';
    return '<h2>Settled</h2>' + (eventCard(G) || '<p>The ship is quiet.</p>') + '<div class="evgate"><button data-act="evgo" class="big hot">Go on to the drop</button></div>';
  };
  draw();
  return true;
}
/* on a losing streak: what has changed, and the free day in bed */
function streakRow(G) {
  if (G.skirmish || !Game.easing(G)) return '';
  var n = G.roster.filter(function (t) { return t.out > 0; }).length;
  return '<div class="boon streak"><b>' + count(G.streak, 'drop') + ' lost in a row.</b> The enemy is easing off and Fleet is stepping in, until your next win. A further loss cuts threat by ' + T.easeBy +
    ' instead of adding to it, and Fleet then fills the pod, each time with better troopers.' + (n ? ' Waiting for the ' + n + ' wounded adds no threat. <button data-act="wait" class="sm">Wait a day</button>' : '') +
    (Game.crowded(G) ? ' <b>The barracks is full, so Fleet has nowhere to put anyone.</b> Dismiss a few to make room. <button data-act="barracks" class="sm">Open the Barracks</button>' : '') + '</div>';
}
function boonRow(G) { return G.boon && Game.boonText(G.boon) ? '<div class="boon"><b>Next drop:</b> ' + Game.boonText(G.boon) + '.</div>' : ''; }
function levelRow(G) {
  var ready = G.roster.filter(function (t) { return Game.waiting(t).any; });
  return ready.length ? '<div class="waitrow lvlrow"><b>' + count(ready.length, 'trooper') + ' with attribute points or feats to choose.</b><button data-act="sheet" data-id="' + ready[0].id + '" class="hot sm">Start with ' + esc(rank(ready[0])) + '</button><button data-act="spendall" class="sm">Choose for everyone</button></div>' : '';
}
/* Auto level up: one switch for the company; a trooper can be built by hand from their sheet */
function autoRow(G) {
  if (G.skirmish) return '';
  var on = Game.autoOn(G), hand = G.roster.filter(function (t) { return t.hand; });
  return '<div class="boon auto' + (on ? '' : ' off') + '"><b>Auto level up: ' + (on ? 'on' : 'off') + '.</b> ' +
    (on ? 'Attribute points and feats are chosen as they are earned, and a free augment slot is filled from the shelf. It never spends requisition.' +
      (hand.length ? ' Built by hand: ' + hand.map(function (t) { return esc(t.name); }).join(', ') + '.' : ' To build one trooper yourself, open their sheet and press Choose by hand.')
      : 'You choose attribute points, feats and augments yourself.') +
    ' <button data-act="autolvl" class="sm">' + (on ? 'Turn off' : 'Turn on') + '</button></div>';
}
/* auto hire and auto equip: both off until switched on, both keep a floor of requisition in the bank */
function autoShipRow(G) {
  if (G.skirmish) return '';
  var hire = !!G.autoHire, eq = !!G.autoEquip;
  return '<div class="boon auto' + (hire ? '' : ' off') + '"><b>Auto hire: ' + (hire ? 'on' : 'off') + '.</b> ' +
    'After each drop and each day, the best recruits fill the barracks up to ' + Game.hireTarget(G) + ' troopers (every pod seat, the reserve rail and two spare beds), what the company lacks first, while ' + T.autoKeep + ' RQ stays in the bank.' +
    ' <button data-act="autohire" class="sm">' + (hire ? 'Turn off' : 'Turn on') + '</button></div>' +
    '<div class="boon auto' + (eq ? '' : ' off') + '"><b>Auto equip: ' + (eq ? 'on' : 'off') + '.</b> ' +
    'An empty gear slot takes the best item off the shelf, or else the item that suits the class for ' + D.GEAR_COST.buy + ' RQ while ' + T.autoKeep + ' RQ stays in the bank. Every pouch gets ' + count(T.autoMeds, 'medipack') + ' for ' + T.medCost + ' RQ. Free augment slots fill from the shelf. Upgrades stay yours to choose.' +
    ' <button data-act="autoequip" class="sm">' + (eq ? 'Turn off' : 'Turn on') + '</button></div>' +
    '<div class="boon auto' + (G.autoAug ? '' : ' off') + '"><b>Auto augment: ' + (G.autoAug ? 'on' : 'off') + '.</b> ' +
    'After each drop and each day, every free augment slot is filled: from the shelf first, then bought, what suits the class and then the world ahead, while ' + T.autoKeep + ' RQ stays in the bank.' +
    ' <button data-act="autoaug" class="sm">' + (G.autoAug ? 'Turn off' : 'Turn on') + '</button></div>' +
    '<div class="boon auto' + (G.autoPromo ? '' : ' off') + '"><b>Auto promote: ' + (G.autoPromo ? 'on' : 'off') + '.</b> ' +
    'After each drop and each day, every trooper who may take the next commission takes it: as far as their experience pays for, then one paid step each while ' + T.autoKeep + ' RQ stays in the bank. NCO ranks still come from level.' +
    ' <button data-act="autopromo" class="sm">' + (G.autoPromo ? 'Turn off' : 'Turn on') + '</button></div>' +
    '<div class="boon auto' + (G.autoUp ? '' : ' off') + '"><b>Auto upgrade: ' + (G.autoUp ? 'on' : 'off') + '.</b> ' +
    'After each drop and each day, the cheapest upgrade in the company is bought again and again, so everyone rises together: a level on any fitted gear, and up-armor for ' + D.UPARMOR.auto.map(function (k) { return D.CLASSES[k].name; }).join(', ') + ', while ' + T.autoUpKeep + ' RQ stays in the bank for ship fittings.' + (G.autoBuy ? ' While Auto purchase is on, these take their turn in its line instead (Armory, Priorities).' : '') +
    ' <button data-act="autoup" class="sm">' + (G.autoUp ? 'Turn off' : 'Turn on') + '</button></div>';
}
/* shipboard training: drills for everyone aboard up to a cap, and cross-training one trooper at a time */
function trainRow(G) {
  if (G.skirmish) return '';
  var on = Game.drillOn(G), cap = Game.drillCap(G), n = G.roster.filter(function (t) { return t.xc; }).length;
  return '<div class="boon auto' + (on ? '' : ' off') + '"><b>Shipboard drills: ' + (on ? 'on' : 'off') + '.</b> ' +
    'Every fit trooper who stays aboard while the squad drops, and everyone on a day you wait, drills for ' + Game.drillXp(G) + ' XP a day, up to level ' + cap + ', ' + D.RANK_NAME[cap - 1] + '. Past that, only drops teach.' +
    (Game.upLvl(G, 'trainer') < Game.upMax('trainer') ? ' A Training deck in the Armory raises the cap.' : '') +
    ' From level ' + T.crossLvl + ' a trooper can cross-train in a second class for ' + T.crossCost + ' RQ and ' + T.crossDays + ' days aboard, and then carries that class\'s ability too' + (n ? ' (' + count(n, 'trooper') + ' on a course now)' : '') + '.' +
    ' <button data-act="drills" class="sm">' + (on ? 'Turn off' : 'Turn on') + '</button></div>';
}
function trainBlock(t) {
  var G = S.G;
  if (G.skirmish) return '';
  if (t.xc) return '<div class="augbay"><span>Cross-training as ' + D.CLASSES[t.xc.k].name + ', day ' + t.xc.d + ' of ' + T.crossDays + '</span><button data-act="crossstop" data-id="' + t.id + '" class="sm ghost">Stop</button></div>';
  var can = t.cls !== 'walker' && t.lvl >= T.crossLvl;
  return '<div class="augbay"><span>' + (t.x2 ? 'Second class: ' + D.CLASSES[t.x2].name + ', ' + D.CLASSES[t.x2].ab.name : t.cls === 'walker' ? 'A Strider crew does not cross-train' : t.lvl < T.crossLvl ? 'Cross-training from level ' + T.crossLvl : 'No second class yet') + '</span>' +
    (can ? '<button data-act="cross" data-id="' + t.id + '" class="sm">' + (t.x2 ? 'Change' : 'Cross-train') + '</button>' : '') + '</div>';
}
function crossBay(id) {
  return function () {
    var G = S.G, t = Game.byId(G, id);
    if (!t) return '<h2>Cross-training</h2><p>That trooper is no longer with the company.</p>';
    var h = '<h2>Cross-training <small>' + esc(rank(t)) + ', ' + D.CLASSES[t.cls].name + '</small></h2>' +
      '<p>A course aboard the ship teaches one other class\'s ability. It costs ' + T.crossCost + ' RQ and takes ' + T.crossDays + ' days the trooper spends aboard instead of dropping; those days go to the course instead of drills. Once learned, the ability fires by itself in the fight beside the trooper\'s own, at ' + Math.round(T.crossPow * 100) + '% strength and recharging ' + T.crossCd + ' times as slowly, with general feats only. Only the ability comes with it, none of the class\'s other traits. One second class at a time: a new course replaces the old one when it is done. Psionics cannot be taught.</p>' +
      '<p><b>' + G.rq + ' RQ</b> on hand.' + (t.x2 ? ' Knows now: <b>' + D.CLASSES[t.x2].name + ', ' + D.CLASSES[t.x2].ab.name + '</b>.' : '') + (t.xc ? ' On the ' + D.CLASSES[t.xc.k].name + ' course, day ' + t.xc.d + ' of ' + T.crossDays + '.' : '') + '</p><div class="auglist">';
    Game.crossList(t).forEach(function (k) {
      var c = D.CLASSES[k], why = Game.crossBlock(G, t, k), on = t.x2 === k || (t.xc && t.xc.k === k);
      h += '<div class="augcard' + (on ? ' on' : '') + '" style="--ac:' + c.color + '"><div class="ch"><b>' + c.ab.name + '</b><span>' + c.name + '</span></div><p>' + esc(D.AB_TEXT[c.ab.id] || c.text) + '</p>' +
        '<div class="cf"><span>' + (why && !on && why !== 'Not enough requisition' ? esc(why) : '') + '</span>' + (on ? '<span class="ok">' + (t.x2 === k ? 'Learned' : 'On the course') + '</span>' : '<button data-act="crossgo" data-id="' + t.id + '" data-k="' + k + '" class="sm' + (why ? ' off' : '') + '">Cross-train, ' + T.crossCost + ' RQ</button>') + '</div></div>';
    });
    return h + '</div>';
  };
}
function changes(list) {
  return list.length ? list.map(function (x) { return '<span class="' + (x.better ? 'ok' : 'bad') + '">' + x.name + ' ' + x.from + x.u + ' to ' + x.to + x.u + '</span>'; }).join(', ') : '';
}

function sheetModal(id) {
  return function () {
    var G = S.G, t = Game.byId(G, id);
    if (!t) return '<h2>Character sheet</h2><p>That trooper is no longer with the company.</p>';
    var c = D.CLASSES[t.cls], p = D.PERS[t.pers], bk = D.BACKS[t.back], tr = D.TRAITS[t.trait], base = D.CLASS_ATTR[t.cls];
    var pts = Game.waiting(t).pts, fl = Game.waiting(t).feats, next = T.xpLvl[t.lvl];
    var quote = p.lines.rest[(G.day + t.id) % p.lines.rest.length];
    var h = '<h2>' + esc(rank(t)) + ' <small>' + c.name + ', level ' + t.lvl + (next ? ', ' + t.xp + ' of ' + next + ' XP' : ', top level') + '</small></h2>';
    h += '<div class="sheet"><div class="scol">';
    h += '<div class="sbox"><b>' + p.name + '</b><p class="quote">' + esc(quote) + '</p><p class="ok">' + p.up + '</p><p class="bad">' + p.down + '</p></div>';
    h += '<div class="sbox"><b>' + bk.name + '</b><p>' + bk.text + ' ' + Object.keys(bk.attr).map(function (k) { return D.ATTR[k].name + ' ' + (bk.attr[k] > 0 ? '+' : '') + bk.attr[k]; }).join(', ') + '.</p></div>';
    h += '<div class="sbox"><b>' + tr.name + '</b><p>' + tr.text + '</p></div>';
    if (t.x2 || t.xc) h += '<div class="sbox"><b>Second class</b><p>' + (t.x2 ? D.CLASSES[t.x2].name + ': ' + D.CLASSES[t.x2].ab.name + ', at ' + Math.round(T.crossPow * 100) + '% strength. ' + esc(D.AB_TEXT[D.CLASSES[t.x2].ab.id] || '') + ' ' : '') + (t.xc ? 'On the ' + D.CLASSES[t.xc.k].name + ' course, day ' + t.xc.d + ' of ' + T.crossDays + '.' : '') + '</p></div>';
    if (t.grief > 0) h += '<div class="sbox"><b class="bad">Grieving</b><p>Nerve down 2 for ' + count(t.grief, 'more day') + '.</p></div>';
    h += '<div class="sbox"><b>Bonds</b>' + bondList(G, t) + '</div>';
    h += '<div class="sbox"><b>Record</b><p>' + count(t.drops, 'drop') + ', ' + count(t.kills, 'kill') + (t.healed ? ', ' + t.healed + ' health restored' : '') + (t.revives ? ', ' + count(t.revives, 'revive') : '') + '.</p></div>';
    h += '</div><div class="scol">';
    h += '<div class="sbox"><b>Attributes</b> <small class="' + (pts ? 'warn' : 'dim') + '">' + (pts ? count(pts, 'point') + ' to spend' : Game.autoOn(G) && !t.hand && !G.skirmish ? 'auto level up spends 2 more each level' : 'no points to spend, 2 more each level') + '</small>';
    D.ATTR_LIST.forEach(function (k) {
      var a = D.ATTR[k], v = t.attr[k], up = {};
      D.ATTR_LIST.forEach(function (q) { up[q] = t.attr[q]; }); up[k] = v + 1;
      var pips2 = ''; for (var i = 1; i <= D.ATTR_MAX; i++) pips2 += '<i class="' + (i <= v ? 'on' : '') + (i === base[k] ? ' base' : '') + '" style="--ac:' + a.color + '"></i>';
      var ch = pts && v < D.ATTR_MAX ? changes(Game.preview(G, t, { attr: up })) : '';
      h += '<div class="arow" title="' + esc(a.text) + '"><span class="an">' + a.name + '</span><span class="av">' + v + '</span><span class="apips">' + pips2 + '</span>' +
        (pts ? '<button data-act="attr" data-id="' + t.id + '" data-k="' + k + '" class="sm' + (v >= D.ATTR_MAX ? ' off' : '') + '">+</button>' : '') +
        '<small class="at">' + (ch || a.text) + '</small></div>';
    });
    h += '<p class="dim legend">The outlined pip is what is usual for the class.</p></div>';
    h += '<div class="sbox"><b>Numbers</b><div class="nums">' + Game.numbers(G, t).map(function (x) { return '<span><i>' + x.name + '</i><b>' + x.v + (x.u || '') + '</b></span>'; }).join('') + '</div></div>';
    h += '</div></div>';
    /* feats */
    h += '<h2>Feats <small>' + t.feats.length + ' taken, one at levels 2, 4, 6, 8 and 10</small></h2>';
    if (t.feats.length) h += '<div class="auglist">' + t.feats.map(function (f) { return '<div class="augcard on" style="--ac:#ffd24a"><div class="ch"><b>' + D.FEATS[f].name + '</b><span>' + (D.FEATS[f].cls ? c.name : 'Taken') + '</span></div><p>' + D.FEATS[f].text + '</p></div>'; }).join('') + '</div>';
    if (fl) {
      var open = D.FEAT_LIST.filter(function (f) { return !Game.featBlock(t, f); }), shut = D.FEAT_LIST.filter(function (f) { var w = Game.featBlock(t, f); return w && w !== 'Already taken' && !(D.FEATS[f].cls && D.FEATS[f].cls !== t.cls); });
      open.sort(function (a, b) { return (D.FEATS[b].cls ? 1 : 0) - (D.FEATS[a].cls ? 1 : 0); });
      h += '<p class="warn">' + count(fl, 'feat') + ' to choose.</p><div class="auglist">';
      open.forEach(function (f) {
        var ch = changes(Game.preview(G, t, { feats: t.feats.concat(f) }));
        h += '<div class="augcard" style="--ac:' + (D.FEATS[f].cls ? c.color : '#7fe1ff') + '"><div class="ch"><b>' + D.FEATS[f].name + '</b><span>' + (D.FEATS[f].cls ? c.name : 'General') + '</span></div><p>' + D.FEATS[f].text + (ch ? '<br><small>' + ch + '</small>' : '') + '</p><div class="cf"><span></span><button data-act="feat" data-id="' + t.id + '" data-f="' + f + '" class="sm">Take</button></div></div>';
      });
      h += '</div>';
      if (shut.length) h += '<details class="shut"' + (S.shutOpen ? ' open' : '') + '><summary>Not yet: ' + count(shut.length, 'feat') + '</summary><div class="auglist">' + shut.map(function (f) { return '<div class="augcard lock" style="--ac:#4a5568"><div class="ch"><b>' + D.FEATS[f].name + '</b><span>' + Game.featBlock(t, f) + '</span></div><p>' + D.FEATS[f].text + '</p></div>'; }).join('') + '</div></details>';
    }
    var nx = G.roster.filter(function (q) { return q.id !== t.id && Game.waiting(q).any; })[0];
    h += '<div class="sheetfoot">' + (Game.waiting(t).any ? '<button data-act="spend" data-id="' + t.id + '">Choose for me</button>' : '') +
      (t.spent || t.feats.length ? '<button data-act="retrain" data-id="' + t.id + '" class="ghost' + (!G.skirmish && G.rq < T.retrain ? ' off' : '') + '">Retrain, ' + T.retrain + ' RQ</button>' : '') +
      (Game.autoOn(G) && !G.skirmish ? '<button data-act="hand" data-id="' + t.id + '" data-v="' + (t.hand ? 0 : 1) + '" class="ghost">' + (t.hand ? 'Back to auto level up' : 'Choose by hand') + '</button>' : '') +
      (nx ? '<button data-act="sheet" data-id="' + nx.id + '">Next: ' + esc(rank(nx)) + '</button>' : '') + '</div>';
    return h;
  };
}
function bondList(G, t) {
  var B = Game.bondsOf(G, t), E = { friend: 'Friends: +4% damage side by side', comrade: 'Comrades: +8% damage and 5% less taken side by side', rival: 'Rivals: +5% damage and 5% more taken side by side' };
  if (!B.length) return '<p class="dim">None yet. Troopers who drop together and come home grow closer; clashing personalities fall out when a drop goes badly.</p>';
  return B.slice(0, 6).map(function (x) {
    return '<p>' + chip(x.t.cls) + ' ' + esc(x.t.name) + ' <span class="' + (x.state === 'rival' ? 'bad' : x.state ? 'ok' : 'dim') + '">' + (x.state ? E[x.state] : x.n > 0 ? 'Getting along (' + x.n + ' of ' + D.BOND.friend + ')' : 'Strained') + '</span></p>';
  }).join('');
}
/* bonds and clashes between this trooper and those already loaded */
function bondTags(G, t) {
  var out = [], with2 = S.pod.concat(S.res);
  with2.forEach(function (id) {
    var q = id !== t.id && Game.byId(G, id), st = q && Sim.bondState(G.bonds, t.id, id);
    if (st) out.push('<span class="tag ' + (st === 'rival' ? 'bad' : 'good') + '">' + { friend: 'Friend', comrade: 'Comrade', rival: 'Rival' }[st] + ': ' + esc(q.name.split(' ').pop()) + '</span>');
  });
  return out.slice(0, 2).join('');
}

function tcard(t, extra, cls) {
  var c = D.CLASSES[t.cls], tr = D.TRAITS[t.trait], lo = T.xpLvl[t.lvl - 1], hi = T.xpLvl[t.lvl] || lo, off = Game.isOfficer(t);
  var xf = t.lvl >= D.LVL_MAX ? 100 : Math.round(100 * (t.xp - lo) / Math.max(1, hi - lo));
  return '<div class="tr ' + (cls || '') + (t.out > 0 ? ' out' : '') + (off ? ' officer' : '') + '" title="' + esc(c.name + ': ' + c.text + ' Strong: ' + c.good + '. Weak: ' + c.bad + '.') + '">' +
    '<div class="trh">' + chip(t.cls) + '<div><b>' + esc(rank(t)) + (off ? STAR : '') + '</b><small>' + c.name + ', ' + Game.rankName(t) + ' (level ' + t.lvl + ')' + (c.slots > 1 ? ', 2 seats' : '') + '</small></div></div>' +
    ribbons(t) + '<div class="xp"><i style="width:' + xf + '%"></i></div>' +
    whoLine(t) + attrRow(t) + '<div class="trait"><b>' + tr.name + '.</b> ' + tr.text + '</div>' + augChips(t) + (extra || '') + '</div>';
}

/* the augment and commission rows on a Barracks card: anyone fits augments, a Sergeant or above can be commissioned,
   and an officer can go on up to Colonel */
function augBlock(t) {
  var G = S.G, h = '', cost = Game.commissionCost(t), nx = Game.nextOff(t), cap = Game.augSlots(t), n = (t.aug || []).length;
  h += '<div class="augbay"><span>Augments ' + n + ' of ' + cap + '</span><button data-act="augs" data-id="' + t.id + '" class="sm' + (n < cap ? ' hot' : '') + '">' + (n < cap ? 'Fit an augment' : 'Change') + '</button></div>';
  if (cost !== null) {
    var more = D.augSlots(t.lvl, t.off + 1) > cap ? ', ' + D.augSlots(t.lvl, t.off + 1) + ' augment slots' : '', perk = nx.cp ? ', command bonus' : '';
    h += '<div class="augbay"><span title="' + esc(nx.text || '') + '">' + (t.off ? 'Next: ' : 'Can be commissioned: ') + nx.name + more + perk + '</span><button data-act="commission" data-id="' + t.id + '" class="sm' + (cost === 0 ? ' hot' : G.rq < cost ? ' off' : '') + '">' + (cost === 0 ? 'Earned, take it free' : (t.off ? 'Promote, ' : 'Commission, ') + cost + ' RQ') + '</button></div>';
  } else if (nx && t.off) h += '<div class="augbay"><span>' + nx.name + ' at level ' + nx.lvl + '</span><span></span></div>';
  return h;
}

function gearBlock(t) {
  var gs = t.gear || {}, parts = [];
  D.GEAR_SLOT_ORDER.forEach(function (s) { var it = gs[s]; if (it) parts.push(D.GEAR[it.k].name + ' ' + it.l); });
  if (t.ua) parts.push(Game.uaName(t.ua));
  if (t.meds) parts.push(count(t.meds, 'medipack'));
  return '<div class="augbay"><span>' + (parts.length ? 'Gear: ' + parts.join(', ') : 'No gear yet') + '</span><button data-act="gear" data-id="' + t.id + '" class="sm">' + (D.GEAR_SLOT_ORDER.some(function (s) { return !gs[s]; }) ? 'Equip' : 'Gear') + '</button></div>';
}
function gearEvoLine(g, l) {
  return '<div class="evos">' + g.evo.map(function (e, k) { var at = 5 * (k + 1), got = l >= at; return '<span class="' + (got ? 'evo' : 'dim') + '">' + (got ? STAR + ' ' : 'Level ' + at + ': ') + e[0] + ', ' + e[1] + '</span>'; }).join('') + '</div>';
}
function gearBay(id) {
  return function () {
    var G = S.G, t = Game.byId(G, id);
    if (!t) return '<h2>Gear</h2><p>That trooper is no longer with the company.</p>';
    var gs = t.gear || {}, pref = D.GEAR_PREF[t.cls] || [], shelf = G.gearShelf || [];
    var h = '<h2>Gear <small>' + esc(rank(t)) + ', ' + D.CLASSES[t.cls].name + '</small></h2>' +
      '<p>One item in each slot, the fourth a personal shield that takes hits before health and comes back after a while out of fire. A new item costs ' + D.GEAR_COST.buy + ' RQ at level 1. Each level after that costs more than the one before, and there is no top level. Level 5 and level 10 are evolutions with a bonus of their own, and every fifth level after 10 brings the second bonus again. An item taken off goes on the shelf at its level and fits anyone for free.</p>' +
      '<p><b>' + G.rq + ' RQ</b> on hand.</p>';
    D.GEAR_SLOT_ORDER.forEach(function (s) {
      var it = gs[s];
      h += '<h3>' + D.GEAR_SLOTS[s] + '</h3><div class="auglist">';
      if (it) {
        var g = D.GEAR[it.k], c = Game.gearUpCost(it), ev = Game.gearEvo(it);
        h += '<div class="augcard on"><div class="ch"><b>' + g.name + ' <span class="uplv">Level ' + it.l + '</span></b><span>' + (ev ? '<span class="evo">' + ev + '</span>' : 'Fitted') + '</span></div><p>' + g.text + '. Now: ' + Game.gearNow(it) + '.</p>' + gearEvoLine(g, it.l) +
          '<div class="cf"><button data-act="gearoff" data-id="' + id + '" data-slot="' + s + '" class="sm ghost">Take off</button><span class="cfb">' + pvBtn('gear', it.k, ' data-tid="' + id + '"') + '<button data-act="gearup" data-id="' + id + '" data-slot="' + s + '" class="sm' + (G.rq < c ? ' off' : '') + '">' + ((it.l + 1) % 5 === 0 ? 'Evolve' : 'Upgrade') + ' to ' + (it.l + 1) + ', ' + c + ' RQ</button></span></div></div>';
      }
      shelf.forEach(function (q, i) {
        if (!D.GEAR[q.k] || D.GEAR[q.k].slot !== s) return;
        h += '<div class="augcard"><div class="ch"><b>' + D.GEAR[q.k].name + ' <span class="uplv">Level ' + q.l + '</span></b><span>on the shelf</span></div><p>' + Game.gearNow(q) + '.</p><div class="cf"><span></span><button data-act="gearfit" data-id="' + id + '" data-i="' + i + '" class="sm">Fit from the shelf</button></div></div>';
      });
      D.GEAR_ORDER.forEach(function (k) {
        var g = D.GEAR[k];
        if (g.slot !== s || (it && it.k === k)) return;
        h += '<div class="augcard"><div class="ch"><b>' + g.name + '</b><span>' + (pref.indexOf(k) >= 0 ? 'Suits a ' + D.CLASSES[t.cls].name : '') + '</span></div><p>' + g.text + '.</p>' + gearEvoLine(g, 0) +
          '<div class="cf"><span>' + (it ? 'Puts the ' + D.GEAR[it.k].name + ' on the shelf' : '') + '</span><span class="cfb">' + pvBtn('gear', k, ' data-tid="' + id + '"') + '<button data-act="gearbuy" data-id="' + id + '" data-k="' + k + '" class="sm' + (G.rq < D.GEAR_COST.buy ? ' off' : '') + '">Buy, ' + D.GEAR_COST.buy + ' RQ</button></span></div></div>';
      });
      h += '</div>';
    });
    var U = D.UPARMOR, ul = t.ua || 0, uc = Game.uaCost(t);
    h += '<h3>Up-armor</h3><div class="auglist"><div class="augcard' + (ul ? ' on' : '') + '"><div class="ch"><b>' + Game.uaName(ul) + (ul ? ' <span class="uplv">Level ' + ul + ' of ' + U.max + '</span>' : '') + '</b><span>On this trooper</span></div>' +
      '<p>Heavier plate fitted to this suit. Every level: +' + Math.round(U.hp * 100) + '% health, ' + Math.round(U.taken * 100) + '% less damage taken, ' + U.spd * 100 + '% slower. From level ' + U.heavyAt + ' the trooper counts as armored: bullets, flame and claws do less, armor piercing and energy weapons more. It stays with the trooper. Now: ' + Game.uaText(ul) + '.</p>' +
      '<div class="cf"><span>' + (ul < U.max ? 'Next: ' + Game.uaName(ul + 1) : '') + '</span><span class="cfb">' + pvBtn('ua', 'ua', ' data-tid="' + id + '"') + (ul < U.max ? '<button data-act="uparmor" data-id="' + id + '" class="sm' + (G.rq < uc ? ' off' : '') + '">Up-armor to ' + (ul + 1) + ', ' + uc + ' RQ</button>' : '<span class="ok">Top level</span>') + '</span></div></div></div>';
    var mc = t.meds || 0, MI = D.ITEMS.medkit;
    h += '<h3>Medipacks</h3><div class="auglist"><div class="augcard' + (mc ? ' on' : '') + '" style="--ac:' + MI.color + '"><div class="ch"><b>Medipacks <span class="uplv">' + mc + ' of ' + T.medCarry + '</span></b><span>Carried into the drop</span></div>' +
      '<p>Each one heals the most hurt trooper within ' + T.medReach + ', the carrier included, by ' + Math.round(T.medHeal * 100) + '% of health. It is used by itself when the carrier falls below ' + Math.round(T.medSelf * 100) + '% health or a squadmate close by below ' + Math.round(T.medOther * 100) + '%, or at once when you press the green badge beside the trooper in the battle list, or select the trooper and press M. Medipacks picked up in the field go in the pouch too, and the ones not used come home.</p>' +
      '<div class="cf"><span></span>' + (mc < T.medCarry ? '<button data-act="medbuy" data-id="' + id + '" class="sm' + (G.rq < T.medCost ? ' off' : '') + '">Buy one, ' + T.medCost + ' RQ</button>' : '<span class="ok">Pouch full</span>') + '</div></div></div>';
    return h;
  };
}
function art(w) { return (/^[AEIOU]/.test(w) ? 'an ' : 'a ') + w; }
function augBay(id) {
  return function () {
    var G = S.G, t = Game.byId(G, id);
    if (!t) return '<h2>Augment bay</h2><p>That trooper is no longer with the company.</p>';
    var mine = t.aug || [], n = mine.length, cap = Game.augSlots(t), stock = G.augStock || {};
    var h = '<h2>Augment bay <small>' + esc(rank(t)) + ', ' + D.CLASSES[t.cls].name + '</small></h2>' +
      '<p>Every trooper carries one augment, and two from First Sergeant. Officers carry more: Lieutenants two, a Captain or Major three, a Lieutenant Colonel or Colonel four. Powers fire by themselves in the fight. A removed augment goes back on the shelf and fits anyone for free.</p>' +
      '<p><b>' + n + ' of ' + cap + '</b> slots used. <b>' + G.rq + ' RQ</b> on hand. The starred ones, listed first, are recommended for ' + art(D.CLASSES[t.cls].name) + ': they suit how the class fights, best first, and auto augment buys them first.</p><div class="auglist">';
    var rec = (D.AUG_PREF[t.cls] || []).filter(function (k) { return D.AUGMENTS[k]; });
    rec.concat(D.AUGMENT_ORDER.filter(function (k) { return rec.indexOf(k) < 0; })).forEach(function (k) {
      var a = D.AUGMENTS[k], on = mine.indexOf(k) >= 0, have = stock[k] > 0, full = n >= cap, isRec = rec.indexOf(k) >= 0;
      var btn = on ? '<button data-act="unfit" data-id="' + id + '" data-aug="' + k + '" class="sm">Remove</button>' :
        full ? '<button class="sm off" data-act="fit">No free slot</button>' :
        '<button data-act="fit" data-id="' + id + '" data-aug="' + k + '" class="sm' + (!have && G.rq < a.cost ? ' off' : '') + '">' + (have ? 'Fit from the shelf' : 'Fit, ' + a.cost + ' RQ') + '</button>';
      h += '<div class="augcard' + (on ? ' on' : '') + (isRec ? ' rec' : '') + '" style="--ac:' + a.color + '"><div class="ch"><b>' + (isRec ? '<i class="recb" title="Recommended for ' + art(D.CLASSES[t.cls].name) + '">&#9733;</i> ' : '') + a.name + '</b><span>' + (isRec ? '<em class="recb">Recommended for ' + art(D.CLASSES[t.cls].name) + '</em>, ' : '') + D.AUG_KIND[a.kind] + (have ? ', ' + stock[k] + ' on the shelf' : '') + '</span></div>' +
        '<p>' + a.text + '</p><div class="cf"><span>' + (on ? '<span class="ok">Fitted</span>' : '') + '</span><span class="cfb">' + pvBtn('aug', k, ' data-tid="' + id + '"') + btn + '</span></div></div>';
    });
    return h + '</div>';
  };
}

/* ------------------------------------------------------------------ previews
   A live look at a call-in, a ship fitting, a class, a gear item, up-armor or an augment before it is bought, from the
   Preview button beside its buy button or from the gallery: the real battle rules and the real renderer on a small staged
   field (Game.pvScene, Sim.stage), a button for each level or evolution worth seeing, and a table of the same scene played
   once for each choice out of sight, one choice a frame. Fittings that change nothing on the field show their numbers.
   Back returns to the bay or the gallery it came from; Close closes it all. */
var PV = { b: null, sc: null, cv: null, ui: {}, acc: 0, hold: 0, vi: 0, list: [], rows: [], subj: null, stack: [] };
var PV_COLS = [['call', 'Call-in kills'], ['evac', 'Taken aboard'], ['kills', 'Kills'], ['dealt', 'Damage'], ['lost', 'Health lost'], ['down', 'Down'], ['clear', 'Field clear']];
function pvBtn(kind, id, extra) { return '<button data-act="pv" data-k="' + kind + '" data-id="' + id + '"' + (extra || '') + ' class="sm ghost pvb" title="Watch it work on a small field before you buy it">Preview</button>'; }
function pvFac() { var w = D.WORLDS[S.world || 0]; return w && D.FACTIONS[w.faction] ? w.faction : 'brood'; }
function up1(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function pvSubj(sj) {
  var G = S.G, t = sj.tid ? Game.byId(G, sj.tid) : null, on = t ? ', on ' + rank(t) : '', x, r;
  sj.t = t;
  if (sj.kind === 'call') { x = D.SUPPORT[sj.id]; sj.name = x.name; sj.sub = D.CAT_NAME[x.cat]; sj.text = x.text; }
  else if (sj.kind === 'fit') { x = D.UPGRADES[sj.id]; sj.name = x.name; sj.sub = 'Ship fitting'; sj.text = x.text + (x.per && Game.upMax(sj.id) !== 1 ? ' Each level after the first: ' + x.per + '.' : ''); sj.card = Game.PV_CARD.indexOf(sj.id) >= 0; }
  else if (sj.kind === 'gear') { x = D.GEAR[sj.id]; sj.cls = t ? t.cls : Game.pvCls('gear', sj.id); sj.name = x.name; sj.sub = D.GEAR_SLOTS[x.slot] + (on || ', on ' + art(D.CLASSES[sj.cls].name)); sj.text = up1(x.text) + '. ' + x.evo.map(function (e, k) { return 'Level ' + 5 * (k + 1) + ', ' + e[0] + ': ' + e[1] + '.'; }).join(' '); }
  else if (sj.kind === 'ua') { sj.cls = t ? t.cls : Game.pvCls('ua'); sj.name = 'Up-armor'; sj.sub = (on || ', on ' + art(D.CLASSES[sj.cls].name)).slice(2); sj.text = 'Heavier plate fitted to one suit. Every level: +' + Math.round(D.UPARMOR.hp * 100) + '% health, ' + Math.round(D.UPARMOR.taken * 100) + '% less damage taken, ' + D.UPARMOR.spd * 100 + '% slower. From level ' + D.UPARMOR.heavyAt + ' the trooper counts as armored.'; }
  else if (sj.kind === 'aug') { x = D.AUGMENTS[sj.id]; sj.cls = t ? t.cls : Game.pvCls('aug', sj.id); sj.name = x.name; sj.sub = D.AUG_KIND[x.kind] + (on || ', on ' + art(D.CLASSES[sj.cls].name)); sj.text = x.text; }
  else { r = sj.ri !== undefined && G.pool[sj.ri] ? G.pool[sj.ri] : null; sj.base = r; if (r) sj.id = r.cls; x = D.CLASSES[sj.id]; sj.name = x.name + (r ? ', ' + r.name : ''); sj.sub = 'Ability: ' + x.ab.name; sj.text = x.text + ' ' + (D.AB_TEXT[x.ab.id] || ''); }
  return sj;
}
function pvOpen(sj) {
  if (!S.G || S.screen === 'battle' || S.screen === 'orbit') return;
  if (S.modal === pvGallery) PV.stack.push(pvGallery);
  else if (S.modal !== pvModal) PV.stack = S.modal ? [S.modal] : [];
  PV.subj = pvSubj(sj); PV.list = Game.pvVariants(S.G, PV.subj); PV.rows = []; PV.vi = 0;
  PV.list.forEach(function (v, i) { if (v.next) PV.vi = i; });
  PV.b = null; PV.cv = null;
  if (!PV.subj.card) pvBuild();
  S.modal = pvModal; draw();
}
function pvBuild() {
  PV.sc = Game.pvScene(S.G, PV.subj, PV.list[PV.vi], pvFac()); PV.b = Sim.stage(PV.sc.o); PV.acc = 0; PV.hold = 0;
  if (PV.cv) R.begin(PV.b);
}
/* each frame while a preview is up: one more row of the table, then the scene steps and draws; it plays again when done */
function pvFrame(dt) {
  var cv = document.getElementById('pvcv'), bar;
  if (!cv || S.modal !== pvModal) return;
  pvStats();
  if (cv !== PV.cv) { PV.cv = cv; R.attach(cv); R.begin(PV.b); }
  PV.acc = Math.min(PV.acc + dt, 0.25);
  while (PV.acc >= STEP && PV.b) {
    PV.acc -= STEP;
    if (PV.b.t >= PV.sc.dur) { PV.hold += STEP; if (PV.hold >= 1.5) pvBuild(); continue; }
    Game.pvScript(PV.b, PV.sc); Sim.step(PV.b, STEP);
  }
  R.draw(PV.b, PV.ui, dt);
  bar = document.getElementById('pvbar'); if (bar) bar.style.width = Math.min(100, 100 * PV.b.t / PV.sc.dur).toFixed(1) + '%';
}
function pvStats() {
  for (var i = 0, el; i < PV.list.length; i++) if (!PV.rows[i]) {
    PV.rows[i] = Game.pvRun(S.G, PV.subj, PV.list[i], pvFac());
    el = document.getElementById('pvtab'); if (el) el.innerHTML = pvTable();
    return;
  }
}
function pvCell(k, v) { return k === 'lost' ? v + '%' : k === 'clear' ? (v < 0 ? 'Not yet' : v.toFixed(1) + ' s') : num(v); }
function pvTable() {
  var sj = PV.subj, cols;
  if (sj.card) return '<table class="pvtab"><tr><th>Choice</th><th>What it gives</th></tr>' + PV.list.map(function (v, i) { return '<tr class="' + (i === PV.vi ? 'on' : '') + (v.now ? ' now' : '') + '"><td>' + esc(v.label) + '</td><td>' + esc(v.note) + '</td></tr>'; }).join('') + '</table>';
  cols = PV_COLS.filter(function (c) { return PV.rows.some(function (r) { return r && r[c[0]] !== null && r[c[0]] !== undefined; }); });
  if (!cols.length) cols = PV_COLS.slice(2);
  return '<table class="pvtab"><tr><th>Choice</th>' + cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr>' + PV.list.map(function (v, i) {
    var r = PV.rows[i];
    return '<tr class="' + (i === PV.vi ? 'on' : '') + (v.now ? ' now' : '') + '"><td>' + esc(v.label) + '</td>' + (r ? cols.map(function (c) { return '<td>' + pvCell(c[0], r[c[0]]) + '</td>'; }).join('') : '<td colspan="' + cols.length + '" class="dim">Playing it out</td>') + '</tr>';
  }).join('') + '</table>';
}
function pvModal() {
  var sj = PV.subj, v = PV.list[PV.vi] || {}, h;
  if (!sj) return '';
  h = '<h2>Preview: ' + esc(sj.name) + ' <small>' + esc(sj.sub) + '</small></h2><p class="pvtext">' + esc(sj.text) + '</p>';
  if (!sj.card) h += '<div class="pvwrap"><canvas id="pvcv"></canvas><div class="pvcap"><b>' + esc(v.label) + '</b><small>' + esc(v.note || '') + '</small></div><i class="pvbar" id="pvbar"></i></div>';
  h += '<div class="pvvar">' + PV.list.map(function (q, i) { return '<button data-act="pvv" data-i="' + i + '" class="sm' + (i === PV.vi ? ' on' : '') + (q.now ? ' now' : '') + '">' + esc(q.label) + '</button>'; }).join('') + '</div>';
  h += '<div class="pvtw" id="pvtab">' + pvTable() + '</div>';
  h += '<p class="dim pvfoot">' + (sj.card ? 'This fitting changes nothing you can watch on the field, so here are its numbers at each step.' :
    'The real battle rules on a small field against ' + D.FACTIONS[pvFac()].name + ', ' + Game.PV_T + ' seconds a run, then it plays again. The table is the same scene played once for each choice. A green line marks what you have now.') + '</p>';
  return h + '<div class="cf"><span></span><span class="cfb">' + (sj.card ? '' : '<button data-act="pvv" data-i="' + PV.vi + '" class="sm ghost">Play again</button>') + (PV.stack.length ? '<button data-act="pvback" class="sm">Back</button>' : '') + '</span></div>';
}
/* everything there is to preview, in one place */
function pvGallery() {
  var G = S.G, h = '<h2>Preview gallery <small>see it work before you buy it</small></h2><p>Every call-in, ship fitting, class, gear item, up-armor level and augment, played out with the real battle rules on a small field against ' + D.FACTIONS[pvFac()].name + '. Each preview shows the levels and evolutions side by side, with numbers from the same scene.</p>';
  function sec(title, kind, ids, nameOf, subOf) {
    h += '<h3>' + title + '</h3><div class="pvgal">' + ids.map(function (id) { return '<button data-act="pv" data-k="' + kind + '" data-id="' + id + '" class="pvg"><b>' + nameOf(id) + '</b><small>' + subOf(id) + '</small></button>'; }).join('') + '</div>';
  }
  sec('Call-ins', 'call', D.SUPPORT_ORDER, function (id) { return D.SUPPORT[id].name; }, function (id) { var L = Game.cupLvl(G, id); return G.unlocked[id] ? (L ? 'Level ' + L : 'Cleared for use') : 'Not cleared yet'; });
  sec('Ship fittings', 'fit', D.UPGRADE_ORDER, function (id) { return D.UPGRADES[id].name; }, function (id) { var l = Game.upLvl(G, id); return (l ? (Game.upMax(id) === 1 ? 'Fitted' : 'Level ' + l) : 'Not fitted') + (Game.PV_CARD.indexOf(id) >= 0 ? ', numbers' : ''); });
  sec('Classes', 'cls', D.CLASS_ORDER, function (id) { return D.CLASSES[id].name; }, function (id) { return D.CLASSES[id].ab.name; });
  sec('Gear', 'gear', D.GEAR_ORDER, function (id) { return D.GEAR[id].name; }, function (id) { return D.GEAR_SLOTS[D.GEAR[id].slot] + ', on ' + art(D.CLASSES[Game.pvCls('gear', id)].name); });
  sec('Up-armor', 'ua', ['ua'], function () { return 'Up-armor'; }, function () { return 'Levels 1 to ' + D.UPARMOR.max + ', on ' + art(D.CLASSES[Game.pvCls('ua')].name); });
  sec('Augments', 'aug', D.AUGMENT_ORDER.filter(function (k) { return D.AUGMENTS[k]; }), function (id) { return D.AUGMENTS[id].name; }, function (id) { return D.AUG_KIND[D.AUGMENTS[id].kind] + ', on ' + art(D.CLASSES[Game.pvCls('aug', id)].name); });
  return h + (PV.stack.length ? '<div class="cf"><span></span><button data-act="pvback" class="sm">Back</button></div>' : '');
}

/* ------------------------------------------------------------------ ways to win */
function adviceHtml(G, z, fk, title) {
  var a = Game.advise(G, z, fk), h = '<div class="advice"><h2>' + title + (a.fails ? ' <small>' + count(a.fails, 'failed drop') + ' here</small>' : '') + '</h2>';
  if (a.facts.length) h += '<ul class="facts">' + a.facts.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>';
  h += '<div class="opts">';
  a.options.forEach(function (o, i) {
    h += '<div class="opt"><div class="on">' + (i + 1) + '</div><div class="ob"><b>' + esc(o.title) + '</b><p>' + esc(o.text) + '</p></div>' +
      (o.act ? '<button data-act="' + o.act + '"' + (o.arg !== null && o.arg !== undefined ? ' data-id="' + o.arg + '" data-i="' + o.arg + '" data-v="' + o.arg + '"' : '') + ' class="sm' + (o.off ? ' off' : '') + '">' + esc(o.label) + '</button>' : '') + '</div>';
  });
  return h + '</div></div>';
}
function waysModal(z, fk) { return function () { return adviceHtml(S.G, z, fk, 'Ways to win ' + esc(z.name)); }; }

function aidPicker(G, z) {
  var picks = Game.aidPicks(G, z);
  if (!picks) return '';
  S.aid = S.aid.filter(function (k) { return D.AID[k]; }).slice(0, picks);
  var h = '<h3>Fleet aid <small>' + S.aid.length + ' of ' + picks + ', free after ' + count(Game.failsAt(G, z), 'failed drop') + ' here</small></h3><div class="supgrid aidgrid">';
  D.AID_ORDER.forEach(function (k) {
    var a = D.AID[k];
    h += '<button data-act="aid" data-id="' + k + '" class="sup aid' + (S.aid.indexOf(k) >= 0 ? ' on' : '') + '"><b>' + a.name + '</b><small>' + a.text + '</small></button>';
  });
  return h + '</div>';
}
function podCapNow() { return Game.podCap(S.G) + (S.aid.indexOf('seat') >= 0 && S.zone && Game.aidPicks(S.G, S.zone) ? 1 : 0); }      /* the first pod */
function seatsNow() { return podCapNow() + Game.podCap(S.G) * (Game.pods(S.G) - 1); }
function podList(extra) { var G = S.G, l = S.pod.map(function (q) { return Game.byId(G, q); }).filter(Boolean); return extra ? l.concat(extra) : l; }
function packNow(extra) { return Game.packPods(S.G, podList(extra), podCapNow()); }

function barracksTab() {
  var G = S.G, h = '<h2>Company roster <small>' + G.roster.length + ' of ' + Game.rosterCap(G) + ' bunks</small></h2>' +
    '<div class="pvhead"><button data-act="pvgal" class="sm">Preview gallery</button><span class="dim">Watch any class, gear item, up-armor level or augment work before you buy it.</span></div>';
  var stock = G.augStock || {}, shelf = D.AUGMENT_ORDER.filter(function (k) { return stock[k] > 0; }).map(function (k) { return D.AUGMENTS[k].name + (stock[k] > 1 ? ' x' + stock[k] : ''); });
  h += '<p class="note">' + STAR + ' <b>Ranks.</b> ' + D.RANK_NAME.join(', ') + ', one rank a level. Officers are a separate commission, one step at a time: ' +
    D.OFFICER.slice(1).map(function (o) { return o.name + ' ' + o.cost + ' RQ' + (o.lvl > D.COMMISSION_LVL ? ' (level ' + o.lvl + ')' : ''); }).join(', ') + '. A Sergeant or above can take the first. Experience earns each step for free (' +
    D.OFFICER.slice(1).map(function (o) { return o.free; }).join(', ') + ' XP); an earned step waits here until you take it, so a trooper can stay an NCO. A commission keeps the trooper\'s level. ' +
    'Every trooper carries one augment, two from First Sergeant; Lieutenants carry two, a Captain or Major three, a Lieutenant Colonel or Colonel four. From Major, the senior officer in the pod gives a command bonus: more command points at the landing, and from Lieutenant Colonel faster. Augments are special powers and implants that work by themselves in the fight.' +
    (shelf.length ? ' On the shelf, free to fit: ' + shelf.join(', ') + '.' : '') + '</p>';
  h += autoRow(G) + autoShipRow(G) + trainRow(G) + levelRow(G);
  h += '<div class="grid">';
  G.roster.forEach(function (t) {
    var c = D.CLASSES[t.cls];
    h += tcard(t, '<div class="trs">' + c.text + '</div><div class="trs">' + count(t.drops, 'drop') + ', ' + count(t.kills, 'kill') + (t.healed ? ', ' + t.healed + ' health restored' : '') + (t.revives ? ', ' + count(t.revives, 'revive') : '') + (t.honors ? ', ' + count(t.honors, 'mission honor') : '') + '</div>' + (t.feats.length ? '<div class="trs feats">' + t.feats.map(function (f) { return '<span title="' + esc(D.FEATS[f].text) + '">' + D.FEATS[f].name + '</span>'; }).join(', ') + '</div>' : '') + '<div class="quote">' + esc(D.PERS[t.pers].lines.rest[(G.day + t.id) % 3]) + '</div>' + '<div class="augbay"><span></span>' + sheetBtn(t) + '</div>' + augBlock(t) + gearBlock(t) + trainBlock(t) +
      '<div class="tra">' + (t.out > 0 ? '<span class="bad">Wounded, ' + t.out + ' day' + (t.out > 1 ? 's' : '') + '</span>' : '<span class="ok">Ready</span>') +
      '<button data-act="dismiss" data-id="' + t.id + '" class="ghost sm">Dismiss</button></div>');
  });
  h += '</div><h2>Requisition <small>new faces every day</small></h2><div class="grid">';
  G.pool.forEach(function (t, i) {
    h += tcard(t, (t.local ? '<div class="trs vol">A volunteer from ' + esc(t.local) + ', at ' + Math.round(D.FOB.volunteer * 100) + '% of the price.</div>' : '') + '<div class="trs">' + D.CLASSES[t.cls].text + '</div><div class="tra">' + pvBtn('cls', t.cls, ' data-ri="' + i + '"') + '<button data-act="recruit" data-i="' + i + '"' + (G.rq < t.price ? ' class="off"' : '') + '>Requisition, ' + t.price + ' RQ</button></div>');
  });
  if (!G.pool.length) h += '<p class="dim">Nobody left on the list today.</p>';
  h += '</div>';
  if (G.memorial.length) {
    h += '<h2>Memorial wall</h2><div class="wall">';
    G.memorial.slice().reverse().forEach(function (m) { h += '<div>' + chip(m.cls) + ' <b>' + Game.rankOf(m) + ' ' + esc(m.name) + '</b> fell at ' + esc(m.zone) + ' on day ' + m.day + ' with ' + count(m.kills, 'kill') + (m.healed ? ' and ' + m.healed + ' health restored' : '') + '.</div>'; });
    h += '</div>';
  }
  return h;
}

/* ------------------------------------------------------------------ records */
function num(n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function recVal(k, v) { return num(v) + (D.RECORDS[k].unit ? ' ' + D.RECORDS[k].unit : ''); }
/* kills by hostile type as a row of counts, largest first, and the kills from before records were kept */
function kbList(kb, total) {
  var ks = Object.keys(kb || {}).sort(function (a, c) { return kb[c] - kb[a]; }), known = 0, h = '';
  ks.forEach(function (k) { known += kb[k]; h += '<span class="kbi"><b>' + num(kb[k]) + '</b> ' + esc(Game.typeName(k)) + ' <small>' + esc(Game.typeFaction(k)) + '</small></span>'; });
  if (total > known) h += '<span class="kbi dim"><b>' + num(total - known) + '</b> before records were kept</span>';
  return h || '<span class="dim">No kills yet.</span>';
}
function recordsTab() {
  var G = Game.recs(S.G), st = G.stats, h = '<h2>Records <small>kept with this campaign and saved with it</small></h2>';
  h += '<div class="recbar"><button data-act="recfile">Write the records to a file</button><span class="dim">A spreadsheet file (.csv): every trooper with kills by hostile type, the company records, kills by call-in and the mission log.</span></div>';
  h += '<div class="rgrid">' + [['Drops', st.drops], ['Won', st.wins], ['Hostiles destroyed', st.kills], ['Killed in action', st.kia], ['Taken aboard', st.evac || 0]].map(function (p) { return '<div class="rstat"><b>' + num(p[1]) + '</b><span>' + p[0] + '</span></div>'; }).join('') + '</div>';
  h += '<h3>Company records</h3><table class="rtab"><tr><th>Record</th><th>Best</th><th>By</th><th>Where</th><th>Day</th></tr>' + D.RECORD_ORDER.map(function (k) {
    var r = G.rec[k];
    return '<tr><td>' + D.RECORDS[k].name + '</td><td><b>' + (r ? recVal(k, r.v) : '<span class="dim">Not set</span>') + '</b></td><td>' + (r && r.who ? (r.cls ? chip(r.cls) + ' ' : '') + esc(r.who) : '') + '</td><td>' + (r ? esc(r.zone) : '') + '</td><td>' + (r ? r.day : '') + '</td></tr>';
  }).join('') + '</table>';
  var rows = Game.scoreboard(G), sk = S.recSort || 'kills', SORT = [['kills', 'Kills'], ['dealt', 'Damage'], ['healed', 'Healed'], ['drops', 'Drops'], ['honors', 'Honors']];
  rows.sort(function (a, c) { return c[sk] - a[sk] || c.kills - a.kills; });
  h += '<h3>Scoreboard <small>press a trooper for kills by hostile type</small></h3><div class="rsort">Sort by ' + SORT.map(function (p) { return '<button data-act="recsort" data-k="' + p[0] + '" class="sm' + (sk === p[0] ? ' on' : ' ghost') + '">' + p[1] + '</button>'; }).join('') + '</div>';
  h += '<table class="rtab score"><tr><th>#</th><th>Trooper</th><th>Drops</th><th>Kills</th><th>Bosses</th><th>Damage</th><th>Healed</th><th>Revives</th><th>Honors</th><th>Best drop</th></tr>';
  rows.forEach(function (r, i) {
    var open = S.recOpen === r.id;
    h += '<tr data-act="recopen" data-id="' + r.id + '" class="rrow' + (r.fallen ? ' fallen' : '') + (open ? ' open' : '') + '"><td>' + (i + 1) + '</td><td>' + chip(r.cls) + ' <b>' + esc(r.rank + ' ' + r.name) + '</b>' + (r.fallen ? ' <span class="bad">Fallen</span>' : '') + '</td><td>' + r.drops + '</td><td><b>' + num(r.kills) + '</b></td><td>' + r.bossKills + '</td><td>' + num(r.dealt) + '</td><td>' + num(r.healed) + '</td><td>' + r.revives + '</td><td>' + r.honors + '</td><td>' + num(r.bestK) + '</td></tr>';
    if (open) h += '<tr class="kbrow"><td></td><td colspan="9">' + kbList(r.kb, r.kills) + '</td></tr>';
  });
  h += '</table>';
  var kt = Object.keys(G.kb);
  h += '<h3>Hostiles destroyed by type <small>by the whole company, call-ins included</small></h3>';
  if (!kt.length) h += '<p class="note">Nothing yet. Every drop from now on is counted.</p>';
  else {
    var facs = {};
    kt.forEach(function (k) { var f = k.split(':')[0]; (facs[f] = facs[f] || []).push(k); });
    Object.keys(facs).forEach(function (f) {
      var ks = facs[f].sort(function (a, c) { return G.kb[c] - G.kb[a]; }), top = G.kb[ks[0]] || 1;
      h += '<div class="kbfac"><b>' + esc(Game.typeFaction(ks[0])) + '</b>' + ks.map(function (k) { return '<div class="kbbar"><span>' + esc(Game.typeName(k)) + '</span><i style="width:' + Math.max(2, Math.round(100 * G.kb[k] / top)) + '%"></i><b>' + num(G.kb[k]) + '</b></div>'; }).join('') + '</div>';
    });
  }
  var cks = Object.keys(G.callKills).sort(function (a, c) { return G.callKills[c] - G.callKills[a]; });
  h += '<h3>Kills by call-in <small>strikes, sentry pods and the pods landing</small></h3>' + (cks.length ? '<div class="kbfac">' + cks.map(function (k) { return '<div class="kbbar"><span>' + esc(Game.callName(k)) + '</span><i style="width:' + Math.max(2, Math.round(100 * G.callKills[k] / G.callKills[cks[0]])) + '%"></i><b>' + num(G.callKills[k]) + '</b></div>'; }).join('') + '</div>' : '<p class="note">Nothing yet.</p>');
  h += '<h3>Mission log <small>the last ' + T.logMax + ' drops; press one for its debrief</small></h3>';
  if (!G.log.length) h += '<p class="note">Every drop from now on is written here.</p>';
  for (var i = G.log.length - 1; i >= 0; i--) {
    var e = G.log[i], rs = e.result === 'won' ? (e.type === 'endless' ? 'Lifted out' : 'Won') : e.result === 'extracted' ? 'Extracted' : e.type === 'endless' ? 'Overrun' : 'Lost';
    h += '<div class="logi' + (S.logOpen === i ? ' open' : '') + '" data-act="logopen" data-i="' + i + '"><b>Day ' + e.day + '</b> ' + esc(e.zone) + (e.replay ? ' (again)' : '') + ': <span class="' + (e.result === 'won' ? 'good' : 'warn') + '">' + rs + '</span>, ' + num(e.kills) + ' destroyed in ' + e.time + ' s' + (e.waves ? ', ' + count(e.waves, 'wave') : '') + (e.rq ? ', +' + num(e.rq) + ' RQ' : '') + (e.orbit ? '. Orbit: ' + esc(e.orbit) : '') + (e.mvp ? '. Honors: ' + esc(e.mvp) : '') + '</div>';
    if (S.logOpen === i) {
      var lx = e.lines.some(function (l) { return l.x !== undefined; });
      h += '<div class="tscroll"><table class="rtab logt"><tr><th>Trooper</th><th>Kills</th><th>Damage</th><th>Healed</th>' + (lx ? '<th>XP</th>' : '') + '<th>After</th></tr>' + e.lines.map(function (l) {
        return '<tr><td>' + chip(l.c) + ' ' + esc(l.n) + '</td><td>' + num(l.k) + '</td><td>' + num(l.d) + '</td><td>' + num(l.h) + '</td>' + (lx ? '<td>' + (l.s === 'kia' || l.x === undefined ? '' : '+' + num(l.x)) + '</td>' : '') + '<td>' + (l.s === 'kia' ? '<span class="bad">Killed in action</span>' : l.s === 'wounded' ? '<span class="warn">Wounded' + (l.e ? ', taken aboard' : '') + '</span>' : '<span class="ok">Fit for duty</span>') + '</td></tr>';
      }).join('') + '</table></div>';
      var lc = Object.keys(e.calls || {});
      if (lc.length) h += '<p class="note">Call-in kills: ' + lc.map(function (k) { return esc(Game.callName(k)) + ' ' + num(e.calls[k]); }).join(', ') + '.</p>';
    }
  }
  return h;
}

/* ------------------------------------------------------------------ Buy all, Auto purchase and their priorities */
function priChip(G, key) {
  var p = Game.buyPri(G, key);
  return '<button data-act="bpri" data-key="' + key + '" class="sm ghost pri pri-' + p + '" title="Priority for Buy all and Auto purchase: press to change it (High, Normal, Low, Skip)">Priority: ' + D.BUY_PRI[p].name + '</button>';
}
function buyBar(G) {
  if (G.skirmish) return '';
  var L = Game.buyAllList(G), first = Game.buyPlan(G, !!G.autoUp)[0], save = first && G.rq - first.cost < T.autoBuyKeep;
  return '<div class="buybar"><button data-act="buyall" class="sm' + (L.buy.length ? ' hot' : '') + '">Buy all' + (L.buy.length ? ': ' + count(L.buy.length, 'upgrade') + ', ' + L.total + ' RQ' : '') + '</button>' +
    '<button data-act="buypri" class="sm">Priorities</button><span class="dim">Buy all takes the next level of every ship fitting and call-in not on Skip, as far as the bank goes, and lists it first.</span></div>' +
    '<div class="boon auto' + (G.autoBuy ? '' : ' off') + '"><b>Auto purchase: ' + (G.autoBuy ? 'on' : 'off') + '.</b> ' +
    'After each drop and each day, ship fittings and call-in levels are bought in the order set in Priorities' + (G.autoUp ? ', with gear and up-armor from Auto upgrade taking their turn,' : '') + ' while ' + T.autoBuyKeep + ' RQ stays in the bank. When the next one costs more, it saves for it and buys nothing after it.' +
    (G.autoBuy && first ? ' Next: ' + esc(first.name) + ', ' + first.cost + ' RQ' + (save ? ', saving for it' : '') + '.' : '') +
    ' <button data-act="autobuy" class="sm">' + (G.autoBuy ? 'Turn off' : 'Turn on') + '</button></div>';
}
function buyList(list) { return '<ol class="bplan">' + list.map(function (n) { return '<li>' + esc(n.name) + ', ' + n.cost + ' RQ' + (n.pri ? ' <span class="dim">' + D.BUY_PRI[n.pri].name + '</span>' : '') + '</li>'; }).join('') + '</ol>'; }
function buyAllModal() {
  var G = S.G, L = Game.buyAllList(G), h = '<h2>Buy all <small>' + G.rq + ' RQ in the bank</small></h2>';
  if (!L.buy.length) return h + '<p>' + (L.short.length ? 'Nothing fits in the bank yet. The first in line is ' + esc(L.short[0].name) + ', ' + L.short[0].cost + ' RQ.' : 'Nothing to buy: every fitting and call-in is done or on Skip.') + '</p>';
  h += '<p>The next level of each, in the order set in Priorities:</p>' + buyList(L.buy) +
    '<p><b>' + L.total + ' RQ</b> in all, leaving ' + L.left + ' RQ.' + (L.short.length ? ' Not enough left for ' + L.short.map(function (n) { return esc(n.name) + ' (' + n.cost + ' RQ)'; }).join(', ') + '.' : '') + '</p>' +
    '<div class="cf"><span></span><button data-act="buyallgo" class="hot">Buy these, ' + L.total + ' RQ</button></div>';
  return h;
}
function buyPriModal() {
  var G = S.G, plan = Game.buyPlan(G, !!G.autoUp), locked = D.SUPPORT_ORDER.filter(function (id) { return !G.unlocked[id]; });
  var h = '<h2>Priorities <small>for Buy all and Auto purchase</small></h2>' +
    '<p class="note">Next in line is the purchase whose price is lowest once High counts it at a quarter, Normal at half and Low in full, so a High one comes first even at four times the price of a Low one. Skip is never bought by either. A call-in you do not carry starts on Skip; everything else starts on Normal.' + (G.autoUp ? ' With Auto upgrade on, gear and up-armor take their turn as one line.' : '') + '</p>' +
    '<h3>In line now</h3>' + (plan.length ? buyList(plan.slice(0, 8)) : '<p class="dim">Nothing to buy: everything is done or on Skip.</p>');
  function row(key, name, sub) {
    var p = Game.buyPri(G, key);
    return '<div class="bprow"><div><b>' + esc(name) + '</b><small>' + sub + '</small></div><span class="bpseg">' + D.BUY_PRI_ORDER.map(function (q) {
      return '<button data-act="bprisel" data-key="' + key + '" data-p="' + q + '" class="sm' + (q === p ? ' on' : '') + '">' + D.BUY_PRI[q].name + '</button>'; }).join('') + '</span></div>';
  }
  function next(key, none) { var n = Game.buyNext(G, key); return n ? 'Next: ' + esc(n.name) + ', ' + n.cost + ' RQ' : none; }
  h += '<h3>Ship fittings</h3>' + D.UPGRADE_ORDER.map(function (id) {
    var u = D.UPGRADES[id];
    return row('fit:' + id, u.name, next('fit:' + id, u.need && !G.ups[u.need] ? 'Needs ' + D.UPGRADES[u.need].name : 'Nothing left to buy'));
  }).join('');
  h += '<h3>Call-ins</h3>' + D.SUPPORT_ORDER.filter(function (id) { return G.unlocked[id]; }).map(function (id) {
    return row('call:' + id, D.SUPPORT[id].name, ((G.slots || []).indexOf(id) >= 0 ? 'Carried. ' : 'Not carried. ') + next('call:' + id, ''));
  }).join('') + (locked.length ? '<p class="dim">Not cleared for use yet: ' + locked.map(function (id) { return D.SUPPORT[id].name; }).join(', ') + '. Clearing one stays your choice; it joins this list once cleared.</p>' : '');
  if (G.autoUp) h += '<h3>Gear and up-armor</h3>' + row('gear', 'Auto upgrade', next('gear', 'Nothing to upgrade'));
  return h + '<div class="cf"><span></span><button data-act="bprireset" class="sm">Put every priority back to the start</button></div>';
}
function boughtLines(list) {
  var ship = list.filter(function (a) { return a.kind !== 'gear'; }), gear = list.filter(function (a) { return a.kind === 'gear'; });
  return ship.map(function (a) { return '<br>' + esc(a.name) + ', ' + a.cost + ' RQ.'; }).join('') +
    (gear.length ? '<br>Gear and up-armor: ' + count(gear.length, 'upgrade') + ', ' + gear.reduce(function (s, a) { return s + a.cost; }, 0) + ' RQ.' : '');
}

function armoryTab() {
  var G = S.G, h = '<h2>Call-ins <small>bring ' + Game.slotCap(G) + ' on each drop</small></h2>' +
    '<div class="pvhead"><button data-act="pvgal" class="sm">Preview gallery</button><span class="dim">Watch any call-in, fitting, class, gear item or augment work, level by level, before you buy it.</span></div>' + buyBar(G);
  h += '<p class="note">Every level of a call-in adds ' + Math.round(D.CUP.per * 100) + '% to its damage and healing and takes ' + Math.round(D.CUP.cd * 100) + '% off its recharge, down to half. Level ' + D.CUP.evo[0] + ' and level ' + D.CUP.evo[1] + ' are evolutions that change how it works. There is no top level.</p><div class="grid">';
  D.SUPPORT_ORDER.forEach(function (id) {
    var s = D.SUPPORT[id], own = G.unlocked[id], L = Game.cupLvl(G, id), ev = D.SUPPORT_EVO[id], c = Game.cupCost(G, id), cdNow = Math.round(s.cd * Math.max(D.CUP.cdMin, 1 - D.CUP.cd * L));
    var evo = ev ? '<div class="evos">' + ev.map(function (e, k) { var at = D.CUP.evo[k], got = L >= at; return '<span class="' + (got ? 'evo' : 'dim') + '" title="' + esc(e[1]) + '">' + (got ? STAR + ' ' : 'Level ' + at + ': ') + e[0] + (got ? '' : ', ' + e[1]) + '</span>'; }).join('') + '</div>' : '';
    h += '<div class="card cat-' + s.cat + (own ? ' own' : '') + '"><div class="ch"><b>' + s.name + (L ? ' <span class="uplv">Level ' + L + '</span>' : '') + '</b><span>' + D.CAT_NAME[s.cat] + '</span></div><p>' + s.text + (L ? ' Power +' + Math.round(D.CUP.per * 100 * L) + '%.' : '') + '</p>' + evo +
      '<div class="cf"><span>' + s.cp + ' CP, ' + cdNow + ' s recharge</span><span class="cfb">' + (own ? priChip(G, 'call:' + id) : '') + pvBtn('call', id) + (own ? '<button data-act="cupbuy" data-id="' + id + '"' + (G.rq < c ? ' class="off"' : '') + '>' + (D.CUP.evo.indexOf(L + 1) >= 0 ? 'Evolve' : 'Upgrade') + ' to ' + (L + 1) + ', ' + c + ' RQ</button>' : '<button data-act="unlock" data-id="' + id + '"' + (G.rq < s.cost ? ' class="off"' : '') + '>Clear for use, ' + s.cost + ' RQ</button>') + '</span></div></div>';
  });
  h += '</div><h2>Ship fittings</h2><p class="note">Every fitting evolves twice, and each evolution changes how it works. A fitting with a top level is evolved here once it reaches the top, for the top level\'s price and then half again; one with no top level evolves at level 5 and level 10.</p><div class="grid">';
  D.UPGRADE_ORDER.forEach(function (id) {
    var u = D.UPGRADES[id], l = Game.upLvl(G, id), mx = Game.upMax(id), top = mx && l >= mx, need = u.need && !G.ups[u.need], c = Game.upCost(G, id), evo = Game.upEvo(G, id);
    var fe = D.FIT_EVO[id], fn = Game.fevo(G, id), fc = Game.fevoCost(G, id);
    var evs = fe ? '<div class="evos">' + fe.map(function (e, k) { var got = fn > k; return '<span class="' + (got ? 'evo' : 'dim') + '">' + (got ? STAR + ' ' : (mx ? 'Evolution ' + (k + 1) : 'Level ' + 5 * (k + 1)) + ': ') + e[0] + ', ' + e[1] + '</span>'; }).join('') + '</div>' : '';
    var topBtn = fe && fn < 2 ? '<button data-act="fevo" data-id="' + id + '"' + (G.rq < fc ? ' class="off"' : '') + '>Evolve to ' + fe[fn][0] + ', ' + fc + ' RQ</button>' : '<span class="ok">' + (fe ? 'Fully evolved' : mx > 1 ? 'Top level' : 'Fitted') + '</span>';
    var lv = mx === 1 ? '' : '<span class="uplv">' + (l ? 'Level ' + l + (mx ? ' of ' + mx : '') : mx ? 'Up to level ' + mx : 'No top level') + '</span>';
    h += '<div class="card' + (l ? ' own' : '') + '"><div class="ch"><b>' + u.name + '</b>' + lv + '</div><p>' + u.text + (u.per && mx !== 1 ? ' Each level after the first: ' + u.per + '.' : '') +
      (!mx ? ' Every fifth level is an evolution and counts three times.' : '') + (evo ? ' <b class="evo">' + evo + '</b>' : '') + '</p>' + evs + '<div class="cf"><span>' + (need ? 'Needs ' + D.UPGRADES[u.need].name : top && fe && fn < 2 ? (mx > 1 ? 'Top level' : 'Fitted') : '') + '</span><span class="cfb">' + (Game.buyNext(G, 'fit:' + id) || need ? priChip(G, 'fit:' + id) : '') + pvBtn('fit', id) +
      (top ? topBtn : '<button data-act="buy" data-id="' + id + '"' + (G.rq < c || need ? ' class="off"' : '') + '>' + (l ? 'Level ' + (l + 1) + (!mx && (l + 1) % 5 === 0 ? ', evolves' : '') : 'Fit') + ', ' + c + ' RQ</button>') + '</span></div></div>';
  });
  return h + '</div>';
}

VIEW.bridge = function () {
  return header() + '<main class="page">' + (S.tab === 'sector' ? sectorTab() : S.tab === 'barracks' ? barracksTab() : S.tab === 'records' ? recordsTab() : armoryTab()) + '</main>';
};

VIEW.skirmish = function () {
  var k = S.sk;
  function row(label, key, list, nameOf) {
    return '<div class="skrow"><span>' + label + '</span><div>' + list.map(function (v) { return '<button data-act="sk" data-k="' + key + '" data-v="' + v + '" class="pick' + (String(k[key]) === String(v) ? ' on' : '') + '">' + nameOf(v) + '</button>'; }).join('') + '</div></div>';
  }
  return '<header class="bar"><div class="brand">STEEL<b>FALL</b></div><div class="stats"><span>Skirmish</span></div><nav><button data-act="songs" class="ghost" title="Pick a song, or step through them with [ and ]">Songs</button><button data-act="title" class="ghost">Menu</button></nav></header>' +
    '<main class="page"><h2>Skirmish <small>a level 3 company, four of them commissioned and augmented, every call-in, nothing saved</small></h2>' +
    row('Hostiles', 'faction', D.FACTION_ORDER, function (v) { return D.FACTIONS[v].short; }) +
    row('Ground', 'env', D.ENV_ORDER, function (v) { return D.ENVS[v].name; }) +
    row('Weather', 'weather', D.WEATHER_ORDER, function (v) { return D.WEATHER[v].name; }) +
    row('Mission', 'type', ['clear', 'hold', 'demolish', 'boss', 'endless'], function (v) { return D.TYPES[v].name; }) +
    row('Tier', 'tier', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], function (v) { return v; }) +
    row('Orbital run', 'orbit', ['on', 'off'], function (v) { return v === 'on' ? 'Fly it first' : 'Straight to the drop'; }) +
    '<div class="skinfo"><p><b>' + D.FACTIONS[k.faction].name + '.</b> ' + D.FACTIONS[k.faction].text + ' ' + D.FACTIONS[k.faction].tips + '</p><p><b>' + D.ENVS[k.env].name + '.</b> ' + D.ENVS[k.env].text + '</p><p><b>' + D.WEATHER[k.weather].name + '.</b> ' + D.WEATHER[k.weather].text + '</p></div>' +
    '<div class="waitrow"><button data-act="skplan" class="big">Plan the drop</button></div></main>';
};

/* how hostiles change in this drop */
function evoBrief(G, z, fk) {
  var fac = D.FACTIONS[fk], E = D.EVOLVE[fk], evo = Game.evoOf(z), cat = Object.keys(fac.units).filter(function (k) { var u = fac.units[k]; return u.evoAura && u.min <= Game.tier(G, z); })[0];
  var half = z.type === 'hold' || z.type === 'endless';
  return 'A hostile awake for ' + Math.round(T.evoTime / evo / (half ? T.evoWave : 1)) + ' seconds, or one that downs a trooper, evolves: +' + Math.round((T.evoHp - 1) * 100) + '% health, +' + Math.round((T.evoDmg - 1) * 100) + '% damage, and it ' + E.text + '. It can change once more, into an Apex.' +
    (half ? ' Here they change at half pace, and no wave brings a catalyst.' : '') +
    (cat ? ' The ' + fac.units[cat].name + ' makes hostiles near it change ' + T.evoAuraMul + ' times as fast: kill it first.' : '') +
    (evo > 1 && z.type === 'boss' ? ' The ' + fac.units[fac.boss].name + ' arrives already evolved, with half the usual boost.' : '');
}
VIEW.brief = function () {
  var G = S.G, z = S.zone, fk = S.faction, fac = D.FACTIONS[fk], wxKey = G.weather[z.id], wx = D.WEATHER[wxKey], env = D.ENVS[z.env];
  var cap = seatsNow(), rcap = Game.resCap(G), scap = Game.slotCap(G), npods = Game.pods(G);
  var podT = podList(), seats = Game.seats(podT), packs = packNow() || [podT], used = packs.filter(function (p) { return p.length; }).length;
  var foes = Object.keys(fac.units).filter(function (k) { var u = fac.units[k]; return u.w && u.min <= Game.tier(G, z); }).map(function (k) { return fac.units[k].name; });
  var h = '<header class="bar"><div class="brand">STEEL<b>FALL</b></div><div class="stats"><span>Drop briefing</span></div><nav><button data-act="songs" class="ghost" title="Pick a song, or step through them with [ and ]">Songs</button><button data-act="back" class="ghost">Back</button></nav></header><main class="page brief">';
  h += '<section class="intel"><div class="zt"><span>' + D.TYPES[z.type].name + '</span><span class="tier">Tier ' + Game.tier(G, z) + '</span></div><h2>' + esc(z.name) + '</h2>' +
    (z.brief ? '<p class="zbrief">' + esc(z.brief) + '</p>' : '') +
    '<p class="obj">' + D.TYPES[z.type].text + '</p>' +
    '<div class="irow"><b>Ground</b><span>' + env.name + '. ' + env.text + '</span></div>' +
    '<div class="irow wx-' + wxKey + '"><b>Weather</b><span>' + wx.name + '. ' + wx.text + '</span></div>' +
    '<div class="irow"><b style="color:' + fac.color + '">' + fac.short + '</b><span>' + fac.text + ' ' + fac.tips + '</span></div>' +
    '<div class="irow"><b>Evolving</b><span>' + evoBrief(G, z, fk) + '</span></div>' +
    (Game.adaptOf(G, fk) ? '<div class="irow"><b class="warn">Adapted</b><span>The ' + fac.short + ' have adapted to ' + dtName(Game.adaptOf(G, fk).t).toLowerCase() + ' damage: it does ' + Math.round(Game.adaptOf(G, fk).cut * 100) + '% less to them. It wears off as another type takes the lead.</span></div>' : '') +
    '<div class="irow"><b>Expect</b><span>' + foes.join(', ') + (z.type === 'boss' ? ', and the ' + fac.units[fac.boss].name : z.type === 'endless' ? ', stronger kinds every third wave, and the ' + fac.units[fac.boss].name + ' every fifth' : '') + '.</span></div>' +
    (orbitDueNow() ? '<div class="irow"><b>Orbit</b><span>Hostile ground: the carrier runs the ' + esc(D.ORBIT_FAC[fk].name) + ' picket before the drop. ' + esc(D.ORBIT_FAC[fk].text) + ' How whole the carrier comes through sets how the pods go in.' + (S.set.autoorbit ? ' Auto orbit is on: the crew flies it unless you take the helm.' : '') + '</span></div>' : '') +
    fobBrief(G, z) +
    (G.skirmish ? '' : '<div class="irow"><b>Reward</b><span>' + (z.type === 'endless' ? Game.reward(G, z) + ' RQ banked for every wave beaten, more from every third wave as the tier rises. The squad keeps it even if overrun.' + (Game.endlessBest(G, z) ? ' Best here: ' + count(Game.endlessBest(G, z), 'wave') + '.' : '') : (Game.isReplay(G, z) ? Game.replayPay(G, z) + ' RQ, half of a first clear, plus 15% if nobody goes down. Cleared before: the troopers earn full experience, and threat, the losing streak and the zones stay as they are.' : Game.reward(G, z) + ' RQ, plus 15% if nobody goes down.')) + '</span></div>') +
    (G.boon && Game.boonText(G.boon) ? '<div class="irow"><b>Edge</b><span>' + Game.boonText(G.boon) + ', from the ship, this drop only.</span></div>' : '') +
    (G.skirmish || z.type === 'endless' ? '' : '<div class="irow"><b>Stuck?</b><span><button data-act="waysbrief" class="sm">Ways to win this zone</button></span></div>') +
    aidPicker(G, z) +
    '<h3>Call-ins <small>' + S.G.slots.length + ' of ' + scap + '</small></h3><div class="supgrid">';
  D.SUPPORT_ORDER.forEach(function (id) {
    if (!G.unlocked[id]) return;
    var s = D.SUPPORT[id], on = G.slots.indexOf(id) >= 0, gr = s.cat === 'air' && wx.grounded;
    h += '<button data-act="slot" data-id="' + id + '" class="sup cat-' + s.cat + (on ? ' on' : '') + '" title="' + esc(s.text) + '"><b>' + s.name + '</b><small>' + Math.max(1, s.cp - (Game.fevo(G, 'slot4') >= 1 ? 1 : 0)) + ' CP' + (Game.cupLvl(G, id) ? ', level ' + Game.cupLvl(G, id) : '') + (gr ? ', grounded today' : '') + (id === 'weather' && wx === D.WEATHER.clear ? ', the sky is clear today' : '') + '</small></button>';
  });
  h += '</div></section>';
  h += '<section class="load"><div class="loadh"><h3>Drop pod' + (npods > 1 ? 's' : '') + ' <small>' + seats + ' of ' + cap + ' seats' + (npods > 1 ? ' in ' + npods + ' pods' : '') + '</small></h3><h3>Reserve <small>' + S.res.length + ' of ' + rcap + '</small></h3>' +
    '<button data-act="autofill" class="ghost sm">Best guess</button><button data-act="clearload" class="ghost sm">Clear</button></div>' +
    (used > 1 ? '<div class="podsplit">' + packs.map(function (p, i) { return '<span><b>Pod ' + (i + 1) + (i ? '' : ', the formation') + ':</b> ' + p.map(function (t) { return esc(t.name.split(' ').pop()); }).join(', ') + '</span>'; }).join('') +
      '<small>Each pod gets its own landing zone. The extra ' + (used > 2 ? 'pods draw' : 'pod draws') + ' ' + Math.round(T.extraPod * 100 * (podT.length - packs[0].length)) + '% more hostiles.</small></div>' : '') +
    '<div class="grid tight">';
  G.roster.forEach(function (t) {
    var inPod = S.pod.indexOf(t.id) >= 0, inRes = S.res.indexOf(t.id) >= 0, hn = hints(t, z, wxKey, fk);
    var tags = hn.good.map(function (s) { return '<span class="tag good">' + s + '</span>'; }).join('') + hn.bad.map(function (s) { return '<span class="tag bad">' + s + '</span>'; }).join('');
    var act = t.out > 0 ? '<div class="tra"><span class="bad">Wounded, ' + t.out + ' day' + (t.out > 1 ? 's' : '') + '</span></div>' :
      '<div class="tra"><button data-act="topod" data-id="' + t.id + '" class="sm' + (inPod ? ' on' : '') + '">Pod</button><button data-act="tores" data-id="' + t.id + '" class="sm' + (inRes ? ' on' : '') + '">Reserve</button>' + sheetBtn(t).replace('Character sheet', 'Sheet') + '</div>';
    h += tcard(t, '<div class="tags">' + tags + bondTags(G, t) + '</div>' + act, inPod ? 'inpod' : inRes ? 'inres' : '');
  });
  h += '</div></section></main><footer class="launch"><span>' + (seats ? podT.length + (used > 1 ? ' in ' + used + ' pods, ' : ' in the pod, ') + S.res.length + ' in reserve, ' + G.slots.length + ' call-ins' : 'Put at least one trooper in the pod') + '</span>' + (!G.skirmish && Game.hostileGround(G, z) && Game.fobOf(G, Game.worldOf(z)) ? '<button data-act="fobfly" class="ghost" title="Launch from the base: no orbital run. Fly it: the carrier runs the picket first, for the capital ship\'s pay.">From the base: ' + (G.fobFly ? 'fly the orbital run' : 'no orbital run') + '</button>' : '') + (orbitDueNow() ? '<button data-act="autoorbit" class="ghost" title="On: the crew flies the orbital run, and you can take the helm at any time. Off: you fly it.">Auto orbit: ' + (S.set.autoorbit ? 'on' : 'off') + '</button>' : '') + '<button data-act="autodrop" class="ghost" title="On: every pod lands on a suggested landing zone the moment the battle opens, with the last formation. Off: you pick each zone.">Auto drop: ' + (S.set.autodrop ? 'on' : 'off') + '</button><button data-act="autopush" class="ghost" title="On: a cleared zone pushes into new ground without asking, and a dead boss with hostiles left means clearing the field first. Off: you choose each time.">Auto push: ' + (S.set.autopush ? 'on' : 'off') + '</button><button data-act="launch" class="big' + (seats ? '' : ' off') + '">Launch the pod' + (used > 1 ? 's' : '') + '</button></footer>';
  return h;
};

VIEW.battle = function () {
  return '<div class="battle">' +
    '<div class="btop"><div class="obj"><b id="zname"></b><span id="objtxt"></span></div><div class="bossbar" id="bossbar" hidden><i></i><span></span></div>' +
    '<div class="wxchip" id="wxchip"></div>' +
    '<div class="ctl"><span class="songctl"><button data-act="songprev" class="sm ghost" title="Previous song ([)">&lsaquo;</button><button data-act="songlist" id="bsong" class="sm ghost" title="Songs: pick one, or step through them with [ and ]">&#9835;</button><button data-act="songnext" class="sm ghost" title="Next song (])">&rsaquo;</button></span>' +
    '<button data-act="pause" id="bpause" title="Space">Pause</button><button data-act="speed" id="bspeed" title="F">1x</button>' +
    '<button data-act="stance" id="bstance" title="H: tell the squad to push on or to stand where it is">Advance</button>' +
    '<button data-act="auto" id="bauto" title="A: let the ship call strikes for you">Fire control: yours</button>' +
    '<button data-act="extract" id="bextract" class="danger" title="Abort the drop. An emergency teleport locks on to the survivors and lifts them out after 8 seconds.">Extract</button></div></div>' +
    '<div class="bmid"><div class="squad" id="squad"></div><div class="stage"><canvas id="field"></canvas><div class="banner" id="banner"></div><div class="songpop" id="songpop" hidden></div>' +
    '<div class="orders" id="orders" hidden><div class="olabel" id="olabel"></div><div class="obtns">' +
    D.ORDER_LIST.map(function (k) { var o = D.ORDERS[k]; return '<button data-act="ord" data-id="' + k + '" id="ord-' + k + '" style="--oc:' + o.color + '" title="' + esc(o.text) + '"><b>' + o.name + '</b><small>' + o.key + '</small></button>'; }).join('') +
    '<button data-act="usemedsel" id="bmed" class="ghost med" title="Use a medipack from the selected trooper" hidden>Medipack<small>M</small></button><button data-act="ordall" class="ghost" title="Select the whole squad">All<small>C</small></button><button data-act="ordclear" class="ghost" title="Stop giving orders">Done<small>Esc</small></button></div></div>' +
    '<div class="endcard" id="endcard" hidden></div><div class="endcard bosscard" id="bosscard" hidden></div></div></div>' +
    '<div class="bbot"><div class="cp" id="cp"></div><div class="sups" id="sups"></div>' +
    '<div class="aim" id="aim" hidden><span id="aimtxt"></span><span class="forms" id="forms" hidden>' +
    D.FORM_LIST.map(function (k) { return '<button data-act="form" data-id="' + k + '" class="sm" title="' + esc(D.FORMS[k].text) + '">' + D.FORMS[k].name + '</button>'; }).join('') +
    '<button data-act="formlast" id="bformlast" class="sm" title="Posts and orders from the last drop">Last time</button></span><button data-act="rot" id="brot">Turn</button><button data-act="fire" id="bfire" class="big">Fire</button><button data-act="cancel" class="ghost">Cancel</button></div></div></div>';
};

/* the orbital run: the carrier's run to the drop window, before the drop */
VIEW.orbit = function () {
  return '<div class="battle orbit">' +
    '<div class="btop"><div class="obj"><b id="oname"></b><span id="otxt"></span></div><div class="ohull" id="ohull"></div>' +
    '<div class="ctl"><span class="songctl"><button data-act="songprev" class="sm ghost" title="Previous song ([)">&lsaquo;</button><button data-act="songlist" id="bsong" class="sm ghost" title="Songs: pick one, or step through them with [ and ]">&#9835;</button><button data-act="songnext" class="sm ghost" title="Next song (])">&rsaquo;</button></span>' +
    '<button data-act="pause" id="opause" title="Space">Pause</button><button data-act="speed" id="ospeed" title="F">1x</button>' +
    '<button data-act="oauto" id="oauto" title="A: the crew steers and fires the ship\'s systems">Autopilot: off</button>' +
    '<button data-act="oskip" id="oskip" class="ghost" title="The crew flies the rest of the run at once">Skip</button></div></div>' +
    '<div class="bmid"><div class="stage"><canvas id="space"></canvas><div class="banner" id="obanner"></div><div class="songpop" id="songpop" hidden></div><div class="oaim" id="oaim" hidden><span id="oaimtxt"></span><button data-act="ocancel" class="sm ghost">Cancel</button></div><div class="endcard ocard" id="ocard" hidden></div></div></div>' +
    '<div class="bbot"><div class="ograde" id="ograde"></div><div class="sups" id="oabs"></div></div></div>';
};

VIEW.debrief = function () {
  var r = S.report, G = S.G, won = r.result === 'won';
  var title = r.endless ? (won ? count(r.waves, 'wave') + ' beaten' : 'Overrun') : won ? (r.groundClear ? 'New ground taken' : r.replay ? 'Cleared again' : 'Zone cleared') : r.result === 'extracted' ? 'Extracted' : 'Squad lost';
  var again = S.zone && (S.zone.type === 'endless' || r.replay || (!won && (G.skirmish || !G.done[S.zone.id])));
  var big = r.sector ? sectorPanel(r) : r.liberated ? worldPanel(r) : '';
  if (S.set.dshort) return debriefShort(r, G, won, title, again, big);
  var h = '<main class="page debrief res-' + r.result + '">' + big + '<div class="dhead">' + (won && !big ? celeBanner('mission', title, 'Victory', [r.hue || 30]) : '<h1>' + title + '</h1>') +
    '<p>' + esc(r.zone) + ', ' + r.kills + ' hostiles destroyed in ' + r.time + ' seconds.' + (r.endless ? ' ' + count(r.waves, 'wave') + ' beaten' + (r.best ? ', a new best here' : '') + '.' : '') + (r.mvp ? ' Mission honors go to ' + esc(r.mvp.name) + '.' : '') + '</p><button data-act="dshort" class="sm dtoggle" title="One table: kills, damage, healing, experience and who is fit for duty">Short debrief</button></div><div class="dlines">';
  r.lines.forEach(function (l) {
    var st = l.status === 'kia' ? '<span class="bad">Killed in action</span>' : l.status === 'wounded' ? '<span class="warn">Wounded, out ' + l.days + ' day' + (l.days > 1 ? 's' : '') + (l.evac ? ', taken aboard' : '') + '</span>' : '<span class="ok">Fit for duty</span>';
    h += '<div class="dl st-' + l.status + '">' + chip(l.cls) + '<div class="dn"><b>' + esc(Game.rankOf(l) + ' ' + l.name) + '</b>' + (l.lvlUp ? '<span class="tag good">Promoted</span>' : l.lvls ? '<span class="tag good">Level ' + l.lvl + '</span>' : '') + (l.mvp ? '<span class="tag gold">Mission honors</span>' : '') + (l.flvl ? '<span class="tag">Field level +' + l.flvl + '</span>' : '') + (l.free ? '<span class="tag gold">Earned a free commission: ' + esc(l.free) + '</span>' : '') + (l.slots ? '<span class="tag gold">' + l.slots + ' augment slots</span>' : '') + '</div>' +
      '<div class="ds">' + count(l.kills, 'kill') + '</div><div class="ds">' + l.dealt + ' damage' + (l.healed ? ', ' + l.healed + ' healed' : '') + (l.revived ? ', ' + l.revived + ' revived' : '') + (l.svcAdd ? ', turrets kept up ' + l.svcAdd + ' s longer' : '') + '</div>' +
      '<div class="ds">' + (l.status === 'kia' ? '' : '+' + l.xp + ' XP' + (l.healXp ? '<small class="good">' + l.healXp + ' from healing</small>' : '')) + '</div><div class="dst">' + st + '</div></div>';
  });
  h += '</div>';
  if (r.say && r.say.length) h += '<div class="says">' + r.say.map(function (q) { return '<p>' + chip(q.cls) + ' <b>' + esc(q.name) + '</b> <span class="quote">' + esc(q.text) + '</span></p>'; }).join('') + '</div>';
  h += '<div class="dfoot">' + orbitLine(r) + fobLine(r);
  if (!G.skirmish) {
    if (r.endless) h += '<p><b>+' + r.rq + ' RQ</b> banked from ' + count(r.waves, 'wave') + ' beaten' + (won ? '' : ', all of it kept though the squad was overrun') + (r.bonus ? ' and <b>+' + r.bonus + ' RQ</b> for bringing everyone home on their feet' : '') + '. Threat and the zones are as they were.</p>';
    else if (won) h += '<p><b>+' + r.rq + ' RQ</b>' + (r.replay ? ', half pay for a zone cleared before,' : '') + (r.bonus ? ' and <b>+' + r.bonus + ' RQ</b> for bringing everyone home on their feet' : '') + '.' + (r.clearRq ? ' <b>+' + r.clearRq + ' RQ</b> for clearing the field after the target fell.' : '') + (r.groundRq ? ' <b>+' + r.groundRq + ' RQ</b> for new ground taken' + (r.groundClear > 1 ? ', ' + r.groundClear + ' stretches of it' : '') + '.' : '') + (r.grown > (r.groundClear || 0) ? ' The last stretch of new ground still had hostiles on it, so it paid nothing more.' : '') + (r.megaRq ? ' <b>+' + r.megaRq + ' RQ</b> for bringing down ' + (r.megaKills === 1 ? esc((r.megaDown || [])[0] || 'a Mega') : r.megaKills + ' Megas') + '.' : '') + ((r.megas || 0) > (r.megaKills || 0) ? ' ' + (r.megas - (r.megaKills || 0) === 1 ? 'A Mega' : (r.megas - (r.megaKills || 0)) + ' Megas') + ' still stood at the end and paid nothing.' : '') + (r.orbitRq ? ' <b>+' + r.orbitRq + ' RQ</b> for the ' + esc(r.orbit && r.orbit.capName || 'capital ship') + ' destroyed in orbit.' : '') + (r.replay ? ' Full experience. Threat, the losing streak and the zones are as they were.' : '') + '</p>';
    else if (r.replay) h += '<p>' + esc(r.zone) + ' was cleared before, so this costs nothing but what it cost the troopers. Threat, the losing streak and the zones are as they were.</p>';
    else if (r.streak >= T.easeAt && r.threat <= 0) h += '<p><b>' + count(r.streak, 'drop') + ' lost in a row.</b> They think you are finished and ease off. Threat ' + (r.threat < 0 ? 'falls to ' : 'stays at ') + r.threatNow + '. Waiting for the wounded adds no threat until your next win.</p>';
    else h += '<p>The zone is still theirs, and they know you are coming. Threat ' + (r.threat > 0 ? 'rises to ' + r.threatNow : 'stays at ' + r.threatNow + ', as high as it goes') + '.</p>';
    if (r.replacements) h += '<p>Fleet sent ' + count(r.replacements, 'replacement') + ': ' + r.sent.map(esc).join(', ') + '.</p>';
    if (r.back && r.back.length) h += '<p>The barracks is full, so Fleet surgeons put ' + r.back.map(esc).join(', ') + ' back on duty early.</p>';
    if (r.notes && r.notes.length) h += '<p>' + r.notes.map(esc).join(' ') + '</p>';
    if (r.hired && r.hired.length) h += '<p class="autolist"><b>Auto hire</b><br>' + r.hired.map(esc).join('<br>') + '</p>';
    if (r.equipped && r.equipped.length) h += '<p class="autolist"><b>Auto equip</b>' + r.equipped.map(function (a) { return '<br>' + esc(a.name) + ': ' + esc(a.text) + '.'; }).join('') + '</p>';
    if (r.promoted && r.promoted.length) h += '<p class="autolist"><b>Auto promote</b>' + r.promoted.map(function (a) { return '<br>' + esc(a.name) + ': ' + esc(a.text) + '.'; }).join('') + '</p>';
    if (r.bought && r.bought.length) h += '<p class="autolist"><b>Auto purchase</b>' + boughtLines(r.bought) + '</p>';
    if (S.G && S.G.autoBuy && S.G.buySave) h += '<p class="autolist"><b>Auto purchase</b><br>Saving for ' + esc(S.G.buySave.name) + ', ' + S.G.buySave.cost + ' RQ.</p>';
    if (r.augmented && r.augmented.length) h += '<p class="autolist"><b>Auto augment</b>' + r.augmented.map(function (a) { return '<br>' + esc(a.name) + ': ' + esc(a.text) + '.'; }).join('') + '</p>';
    if (r.upgraded && r.upgraded.length) h += '<p class="autolist"><b>Auto upgrade</b>' + r.upgraded.map(function (a) { return '<br>' + esc(a.name) + ': ' + esc(a.text) + '.'; }).join('') + '</p>';
    if (r.trained && r.trained.length) h += '<p class="autolist"><b>Aboard the ship</b>' + r.trained.map(function (a) { return '<br>' + esc(a.name) + ' ' + esc(a.text) + '.'; }).join('') + '</p>';
    if (r.auto && r.auto.length) h += '<p class="autolist"><b>Auto level up</b>' + r.auto.map(function (a) { return '<br>' + esc(a.name) + ': ' + esc(a.text) + '.'; }).join('') + '</p>';
    var up = G.roster.filter(function (t) { return Game.waiting(t).any; });
    if (up.length) h += '<p class="warn">' + count(up.length, 'trooper') + ' with attribute points or feats to choose. <button data-act="sheet" data-id="' + up[0].id + '" class="hot sm">Level up</button></p>';
    if (r.recovered) h += '<p>' + count(r.recovered, 'augment') + ' recovered from the fallen and put back on the shelf.</p>';
    if (r.gearBack) h += '<p>' + count(r.gearBack, 'piece') + ' of gear recovered from the fallen and put on the shelf.</p>';
    if (r.medsUsed) h += '<p>' + count(r.medsUsed, 'medipack') + ' used. The ones not used came home in the pouches.</p>';
    if (r.records && r.records.length) h += '<p class="good"><b>New company record' + (r.records.length > 1 ? 's' : '') + '.</b> ' + r.records.map(function (x) { return esc(D.RECORDS[x.key].name) + ': ' + recVal(x.key, x.v) + (x.who ? ', ' + esc(x.who) : '') + ' (it was ' + recVal(x.key, x.was) + ')'; }).join('. ') + '.</p>';
    if (r.logged) h += '<p>This drop is written in the mission log, with every trooper\'s kills by hostile type, on the Records screen.</p>';
    if (r.lines.some(function (l) { return l.slots; })) h += '<p class="good">A new augment slot is open. Fit it in the Barracks.</p>';
    if (r.lines.some(function (l) { return l.free; })) h += '<p class="good">A commission step was earned. Take it in the Barracks for free, or leave it and stay an NCO.</p>';
    if (r.newWorld) h += '<p class="good"><b>' + esc(r.newWorld) + '</b> is now in reach.</p>';
    if (r.log) h += '<p class="logline"><b>Log recovered at ' + esc(r.log.zone) + '.</b> ' + esc(r.log.text) + '</p>';
    if (r.evolved) h += '<p>' + count(r.evolved, 'hostile') + ' evolved during the drop.</p>';
    if (r.adapt) h += '<p class="warn"><b>The ' + esc(D.FACTIONS[r.adapt.f].short) + ' have adapted to ' + esc(dtName(r.adapt.t).toLowerCase()) + ' damage.</b> It now does ' + Math.round(r.adapt.cut * 100) + '% less to them, until another type takes the lead. Bring different weapons.</p>';
    if (r.adaptGone) h += '<p class="good">The ' + esc(D.FACTIONS[r.adaptGone.f].short) + ' are no longer adapted to ' + esc(dtName(r.adaptGone.t).toLowerCase()) + ' damage.</p>';
    if (r.campaignWon) h += '<p class="good"><b>The last world is clear. The sector is yours.</b> ' + ((r.tour || 1) > 1 ? 'The ' + Game.tourName(r.tour).toLowerCase() + ' is won. ' : '') + 'The ' + Game.tourName((r.tour || 1) + 1).toLowerCase() + ' waits on the Sector screen: this company, back to Verdance, every zone harder.</p>';
  } else if (r.medsUsed) h += '<p>' + count(r.medsUsed, 'medipack') + ' used.</p>';
  if (r.droneFetch) h += '<p>Drones brought back ' + count(r.droneFetch, 'drop') + '.</p>';
  h += (again ? '<button data-act="retry" class="big">Plan this drop again</button> ' : '') +
    '<button data-act="afterdebrief" class="' + (again ? '' : 'big') + '">' + (G.skirmish ? 'Another skirmish' : 'Back to the bridge') + '</button></div>';
  if (again && S.zone.type !== 'endless' && !r.replay) h += adviceHtml(G, S.zone, S.faction, 'Ways to win this zone');
  h += '</main>';
  return h;
};

/* the orbital run, in a line */
function orbitLine(r) {
  var o = r.orbit;
  return o ? '<p>Orbital run: <b class="og-' + o.k + '">' + esc(o.name) + '</b>, the carrier came through with ' + o.hull + '% of its hull' + (o.capital ? ', and the ' + esc(o.capName) + ' was destroyed' : '') + '.</p>' : '';
}
/* the short debrief: one table of who did what and who is fit for duty, squad totals, the pay in a line, and the way on */
function debriefShort(r, G, won, title, again, big) {
  var tk = 0, td = 0, th = 0, tx = 0, fit = 0, pay = (r.rq || 0) + (r.bonus || 0) + (r.clearRq || 0) + (r.groundRq || 0) + (r.megaRq || 0) + (r.orbitRq || 0);
  var h = '<main class="page debrief short res-' + r.result + '">' + big + '<div class="dhead"><h1>' + title + '</h1>' +
    '<p>' + esc(r.zone) + ', ' + r.kills + ' hostiles destroyed in ' + r.time + ' seconds.' + (r.mvp ? ' Mission honors go to ' + esc(r.mvp.name) + '.' : '') + '</p>' +
    '<button data-act="dshort" class="sm dtoggle on" title="Every line of the debrief">Full debrief</button></div>';
  h += '<div class="tscroll"><table class="rtab dshort"><tr><th>Trooper</th><th>Kills</th><th>Damage</th><th>Healed</th><th>XP</th><th>Status</th></tr>' + r.lines.map(function (l) {
    var dead = l.status === 'kia', hurt = l.status === 'wounded';
    tk += l.kills || 0; td += l.dealt || 0; th += l.healed || 0; tx += dead ? 0 : l.xp || 0; if (!dead && !hurt) fit++;
    var st = dead ? '<span class="bad">Killed in action</span>' : hurt ? '<span class="warn">Wounded, out ' + count(l.days || 1, 'day') + (l.evac ? ', aboard' : '') + '</span>' : '<span class="ok">Fit for duty</span>';
    return '<tr class="st-' + l.status + '"><td>' + chip(l.cls) + ' ' + esc(Game.rankOf(l) + ' ' + l.name) + (l.lvlUp ? ' <span class="tag good">Promoted</span>' : l.lvls ? ' <span class="tag good">Level ' + l.lvl + '</span>' : '') + (l.mvp ? ' <span class="tag gold">Honors</span>' : '') + '</td>' +
      '<td>' + num(l.kills || 0) + '</td><td>' + num(l.dealt || 0) + '</td><td>' + num(l.healed || 0) + (l.revived ? ' <small>+' + l.revived + ' revived</small>' : '') + '</td><td>' + (dead ? '' : '+' + num(l.xp || 0)) + '</td><td>' + st + '</td></tr>';
  }).join('') + '<tr class="tot"><td>Squad</td><td>' + num(tk) + '</td><td>' + num(td) + '</td><td>' + num(th) + '</td><td>+' + num(tx) + '</td><td>' + fit + ' of ' + r.lines.length + ' fit for duty</td></tr></table></div>';
  h += '<div class="dfoot">' + orbitLine(r) + fobLine(r);
  if (!G.skirmish) {
    if (won || r.endless) h += '<p><b>+' + num(pay) + ' RQ</b> in all' + (r.replay ? ', half pay for a zone cleared before' : '') + '.</p>';
    else if (r.replay) h += '<p>Cleared before: no pay, and threat is as it was.</p>';
    else h += '<p>No pay. Threat ' + (r.threat > 0 ? 'rises to ' : r.threat < 0 ? 'falls to ' : 'stays at ') + r.threatNow + '.</p>';
    var up = G.roster.filter(function (t) { return Game.waiting(t).any; });
    if (up.length) h += '<p class="warn">' + count(up.length, 'trooper') + ' with attribute points or feats to choose. <button data-act="sheet" data-id="' + up[0].id + '" class="hot sm">Level up</button></p>';
    if (r.newWorld) h += '<p class="good"><b>' + esc(r.newWorld) + '</b> is now in reach.</p>';
  }
  h += (again ? '<button data-act="retry" class="big">Plan this drop again</button> ' : '') +
    '<button data-act="afterdebrief" class="' + (again ? '' : 'big') + '">' + (G.skirmish ? 'Another skirmish' : 'Back to the bridge') + '</button></div></main>';
  return h;
}

var HOW = '<h2>How to play</h2>' +
  '<p><b>1. Read the zone.</b> Every drop zone has ground, weather for today and one enemy. Each of those favors some troopers and hurts others. The briefing tags every trooper green or red for that drop.</p>' +
  '<p><b>2. Load the pod.</b> Choose who rides down and who waits in reserve. Choose which call-ins the ship keeps ready.</p>' +
  '<p><b>3. Pick the landing zone.</b> The pod hits like a bomb. Land on a camp to crush it, or land clear and let the squad work. Sleeping camps wake when you come inside their faint ring, when you shoot them, or when the clock runs long enough.</p>' +
  '<p><b>4. The squad fights by itself.</b> You hold the sky: orbital strikes, air strikes and drop pods cost command points, which build over time and with every kill. Orbital and air strikes hurt your own troopers too, so watch for DANGER CLOSE.</p>' +
  '<p><b>5. Bring them home.</b> Downed troopers may die or come back wounded. Survivors earn experience toward promotion: for the drop, for kills, for a win, and for health restored and revives, so a busy Medic rises as fast as the fighters. Spend requisition in the Barracks and the Armory.</p>' +
  '<p><b>6. Make officers.</b> Troopers rise one rank a level: Private, Corporal, Sergeant, Staff Sergeant, Master Sergeant, then First Sergeant, Sergeant Major, Command Sergeant Major, Fleet Sergeant Major and Sergeant Major of the Fleet. Officers are a separate commission, taken one step at a time in the Barracks: Second Lieutenant, First Lieutenant, Captain, Major, Lieutenant Colonel, Colonel. A Sergeant or above can take the first step; experience earns each step for free, and it waits until you take it. Everyone carries one augment, two from First Sergeant, and officers up to four. From Major the senior officer in the pod brings more command points. A commission keeps the trooper\'s level. Augments are special powers and implants: chain lightning, a damage ward, a gravity snare, standing back up once per drop, and more. They work by themselves in the fight.</p>' +
  '<p><b>7. If a zone beats you.</b> The debrief lists ways to win it, built from what went wrong: who to bring, what to call, where to land. Fleet also offers free aid on that zone for the next drop. Every open zone has a Ways to win button, and the Sector screen has a difficulty switch and a decoy raid that cuts threat. Threat never goes past ' + T.threatMax + '. After ' + T.easeAt + ' lost drops in a row the enemy eases off until your next win: a further loss cuts threat, waiting for the wounded adds none, and Fleet fills the pod with better troopers each time. Pulling out before anyone is hurt does not count as a lost drop here.</p>' +
  '<p><b>Attributes, feats and personalities.</b> Every trooper has six attributes, a background, a personality and a trait. A level gives 2 attribute points, and levels 2, 4, 6, 8 and 10 a feat. Auto level up chooses them as they are earned and fills a free augment slot from the shelf, never spending requisition. Auto augment, when switched on in the Barracks, also buys augments for empty slots while ' + T.autoKeep + ' RQ stays in the bank. Switch auto level up off in the Barracks, or press Choose by hand on one trooper\'s character sheet to build that one yourself. A personality helps in one way and costs in another: a Hothead flies into a fury when a squadmate falls, a Loner fights best apart, a Dutiful trooper fights best on an order. Troopers with little Nerve may be shaken when someone goes down. Those who drop together become friends and comrades and fight better side by side; those who clash can become rivals; those who lose a friend grieve.</p>' +
  '<p><b>On the ship.</b> Some days there is a scene between drops on the Sector screen. Each choice shows its odds, who they come from, and what success and failure bring. Attributes and personalities decide it; where anyone can go, you pick who. Outcomes can change bonds, experience, requisition and threat, put someone in bed for a day, or give the next drop an edge.</p>' +
  '<p><b>8. Posts and orders.</b> After you set the landing zone, drag each marker to where that trooper should stand, or pick a formation. In the fight, pick a trooper on the map or in the list, then choose an order or send them to a post. ' +
  D.ORDER_LIST.map(function (k) { return '<b>' + D.ORDERS[k].name + '</b>: ' + D.ORDERS[k].text.charAt(0).toLowerCase() + D.ORDERS[k].text.slice(1); }).join(' ') + ' You can do all of this while paused.</p>' +
  '<p><b>9. After the last world.</b> When the last world is clear, the Sector screen offers a second tour: the same company goes back to Verdance with everything it has earned, every zone 6 tiers harder and paying more. Each tour after that is 3 tiers harder again.</p>' +
  '<p><b>10. Endless waves.</b> Every world you have reached has an endless drop on the Sector screen. Waves come from the edges, each harder than the last, with a boss every fifth. Extraction opens once wave 5 is beaten, and pay is by the wave. Inside the drop troopers level up from kills and cleared waves, every second field level adds an augment power, and hostiles drop supplies: med kits, overcharge, shield cells, command point caches, sentry crates and power cores. Threat and the zones are left as they were.</p>' +
  '<p><b>11. Supply drops.</b> Hostiles drop supplies on every mission, not only in endless waves: medipacks, overcharge, shield cells, command point caches, sentry crates, and a power core from every boss. A drop lies there for ' + T.itemLife + ' seconds. A trooper with nothing to shoot goes for the nearest one that is safe to reach, one trooper to each drop. Nobody walks into a sleeping camp\'s ring or up to an awake hostile for one, and a trooper holding a post or guarding someone only goes a short way.</p>' +
  '<p><b>12. Priority call-ins.</b> Right click a call-in button, or press Shift and its number, to make it a priority: P1, then P2 and on in the order you mark them. The ship calls a priority call-in the moment it is ready and has something to hit, before anything else, whether fire control is yours or the ship\'s. With the ship on fire control it also keeps enough command points for the first priority that is off its recharge. Right click again to take it off. The marks carry over to your next drop.</p>' +
  '<p><b>13. Shipboard training.</b> Every fit trooper who stays aboard while the squad drops, and everyone on a day you wait, drills for experience, but drills only take a trooper up to level ' + T.drillCap + ', ' + D.RANK_NAME[T.drillCap - 1] + '. Each level of the Training deck fitting raises that by one and adds 20% to a day\'s drill. Levels past the cap come only from drops. From level ' + T.crossLvl + ' a trooper can cross-train in a second class from the Barracks: ' + T.crossCost + ' RQ and ' + T.crossDays + ' days aboard, and then that class\'s ability fires by itself beside their own, a little weaker and slower to recharge; none of that class\'s other traits come with it. Psionics cannot be taught, and a Strider crew does not cross-train.</p>' +
  '<p><b>14. Shields and up-armor.</b> The fourth gear slot holds a personal shield: a Shield emitter, a light Hardlight buckler that comes back fast, or a heavy Bastion pack that comes back slowly. A shield takes hits before health and recharges after a few seconds out of fire. Energy weapons rip shields, fire and acid barely scratch them, and only half of the hit that breaks one reaches health. Up-armor, in the same Gear screen, fits heavier plate to one trooper: more health and less damage taken each level for a little speed, and from level ' + D.UPARMOR.heavyAt + ' the trooper counts as armored, so bullets, flame and claws do less and armor piercing and energy weapons more.</p>' +
  '<p><b>15. Medipacks and turret upkeep.</b> Every trooper has a pouch for ' + T.medCarry + ' medipacks: buy them in the Gear screen for ' + T.medCost + ' RQ, or pick them up when hostiles drop them. A medipack heals the most hurt trooper within ' + T.medReach + ', the carrier included, by ' + Math.round(T.medHeal * 100) + '% of health. It is used by itself when the carrier falls below ' + Math.round(T.medSelf * 100) + '% health or a squadmate close by below ' + Math.round(T.medOther * 100) + '%. To use one sooner, press the green +N beside the trooper in the battle list, or select the trooper and press M. A trooper who goes down drops their medipacks where they fall, and the ones not used come home. Engineers keep turrets running: an Engineer within ' + T.svcReach + ' of a sentry gun that is running down or hurt gives it ' + T.svcAdd + ' more seconds and a quarter of its health back every ' + T.svcCd + ' seconds, up to twice its first life, and an Engineer with nothing to shoot walks over to one that needs it. That counts for their own sentries, Sentry Pods and sentry crates, not Rigger drones.</p>' +
  '<p><b>16. Auto drop, shuttle and teleport.</b> Auto drop, switched on the title screen or the briefing, lands every pod on a suggested landing zone the moment the battle opens, with the last formation; the Auto drop button on the landing bar does it once. The Fire control annex now goes up to ' + D.SLOT_MAX + ' call-ins, the tenth on key 0. The ' + D.SUPPORT.shuttle.name + ' sets down for ' + D.SUPPORT.shuttle.dur + ' seconds: up to ' + D.SUPPORT.shuttle.seats + ' reserves step off with no impact blast, downed troopers within ' + D.SUPPORT.shuttle.rad + ' are lifted to the ship, and its door gun covers the landing. The ' + D.SUPPORT.teleport.name + ' beams one reserve in and downed troopers within ' + D.SUPPORT.teleport.rad + ' out, at once and in any weather. A trooper taken aboard is wounded for a day and cannot die. Against swarms the Reinforcement Pod is still the stronger way in, because its landing blast clears the ground.</p>' +
  '<p><b>17. Records.</b> The Records screen on the bridge keeps the company records, a scoreboard of every trooper, the fallen included, with kills by hostile type, kills by call-in, and the last ' + T.logMax + ' drops with their debriefs. It is saved with the campaign. Write the records to a file saves it all as a spreadsheet file (.csv). A skirmish keeps no records.</p>' +
  '<p><b>18. Gunships, turrets and the weather.</b> Gunship Loiter and the Spectre Gunship work their circle first; when nothing awake is left in it they fly after the nearest awake hostiles anywhere on the map. Besides the Sentry Pod\'s gun, three turrets come by pod: the ' + D.SUPPORT.rocket.name + ' (long reaching rockets for packs, armor and structures), the ' + D.SUPPORT.flame.name + ' (a long flame cone out to 200 for swarms, and for gunners who stand off from the squad) and the ' + D.SUPPORT.arc.name + ' (a bolt that jumps through a crowd, stuns, and rips shields and machines). The ' + D.SUPPORT.weather.name + ' clears the sky while it stands: no weather penalties, air support back in a sandstorm, no wind; when it falls the weather comes back. Engineers keep every turret and the mast running longer. Drone Rigger drones with nothing to shoot fly out for drops within ' + T.droneReach + ' of their Rigger and bring them back.</p>' +
  '<p><b>19. Fitting evolutions.</b> Every ship fitting evolves twice, and each evolution changes how it works: Crash webbing and Quick release for the pods, a Hull gun on the squad pod, Fire director taking a command point off every call-in, a Laser designator that stops all scatter, and more. A fitting with a top level is evolved on the Armory screen once it reaches the top; one with no top level evolves at level 5 and level 10.</p>' +
  '<p><b>20. Augments for the class.</b> There are ' + D.AUGMENT_ORDER.length + ' augments. On the Augments screen the ones that suit the trooper\'s class are starred, marked Recommended and listed first, best first; auto augment buys those first.</p>' +
  '<p><b>21. Eight worlds, their stories, and enemies that evolve.</b> Past Glasmere lie four more worlds near the First Rift: Myrrhwood, Ironfall, Stormhold and the Null Reach. They bring new ground: the ' + D.ENVS.spore.name + ' (puffballs burst into a cloud that burns and slows), the ' + D.ENVS.wreck.name + ' (heavy cover, and wreckage falling from orbit where a shadow grows), the ' + D.ENVS.static.name + ' (lightning towers discharge on a timer) and the ' + D.ENVS.void.name + ' (gravity wells drag everyone toward a crushing core). ' +
  'Every world has its story on the Sector screen and every zone a briefing line; each zone won recovers a log, and a freed world shows what came after. ' +
  'Hostiles evolve: one left awake for ' + T.evoTime + ' seconds, or one that downs a trooper, becomes Evolved, with ' + Math.round((T.evoHp - 1) * 100) + '% more health, ' + Math.round((T.evoDmg - 1) * 100) + '% more damage and its faction\'s trait: the Brood regrow, the Severed bolt on plate, the Choir refit shields, the Veiled speed up. Later it can become an Apex. From tier 9 every faction fields a catalyst (Mutagen, Armorer, Refit Node, Shaper) that makes those near it change ' + T.evoAuraMul + ' times as fast: one to a fight, two from tier ' + T.catCap2 + ', and never in a wave. On a hold, and in any wave, hostiles change at half pace. On the four outer worlds they change 30% faster and the boss arrives already evolved, with half the usual boost. ' +
  'Between drops the enemy adapts: once one damage type has been half or more of what hurt a faction lately, that faction takes ' + Math.round(T.adaptCut * 100) + '% less of it, until another type takes the lead. The briefing and the Sector screen show both.</p>' +
  '<p><b>22. New ground.</b> Clear a zone, bring down its boss with the field empty, or destroy every marked structure, and the drop pauses: Take the win now, or Push into new ground. Pushing grows the map ' + D.GROW.map(function (g) { return 'to the ' + g.side; }).join(', then ') + ', with fresh camps, cover and hazards; the view pulls back to take it in, and on a small screen it pans over to show it first. ' +
  'The win is already yours, so Extract, a wipe or the clock only end the drop early. Each stretch cleared pays ' + Math.round(T.growPay * 100) + '% more requisition and ' + T.growXp + ' more experience a trooper, with ' + T.growTime + ' more seconds on the clock; Fleet adds ' + T.growCp + ' command points and a supply drop for each push. Holds and endless waves keep their field. ' +
  'Auto push, switched on the title screen, in the briefing or with Always push on the card, takes the push every time without asking; when a boss falls with hostiles left it clears the field first. Extract still ends the drop whenever you want.</p>' +
  '<p><b>23. Mega evolution.</b> Every push into new ground rolls a d20, and the die lands on screen. On ' + T.megaRoll + ' or more, an elite in the farthest new camp is set to mega evolve the moment its camp wakes; a natural 20 sets one in each of the two farthest camps. By faction it is the ' + Object.keys(D.MEGA).map(function (f) { return D.FACTIONS[f].units[D.MEGA[f].key].name; }).join(', the ') + '. ' +
  'A Mega is a giant: far more health, more with every tier, ' + Math.round((T.megaDmg - 1) * 100) + '% more damage at the base, a splash on every hit, its faction\'s trait ' + T.megaTrait + ' times over, and no long stuns. Its camp holds a smaller escort. ' +
  'Bring it down for ' + Math.round(T.megaPay * 100) + '% more requisition, ' + T.megaXp + ' more experience a trooper and a power core; it counts as a boss kill. A Mega still standing at the end pays nothing. Auto push rolls the same die.</p>' +
  '<p><b>24. The orbital run.</b> A drop into hostile ground (a zone not yet taken, on a world not yet freed) starts in orbit: the troop carrier runs the enemy picket to the drop window, about ' + Math.round((D.ORBIT.len - D.ORBIT.x0) / D.ORBIT.spd) + ' seconds, with ' + D.ORBIT.escorts + ' escorts that fight on their own. ' +
  'Every faction meets you with its own ships and its own trick: ' + D.FACTION_ORDER.map(function (f) { return D.ORBIT_FAC[f].name; }).join(', ') + '. ' +
  'Steer with W and S, the arrow keys, or a tap on a lane, and keep out of the red: lane fire from a gunship or the capital ship hits everything in that lane when its count runs out. ' +
  'The ship\'s systems, 1 to ' + D.ORBIT_ORDER.length + ', cost no command points, only time to recharge: ' + D.ORBIT_ORDER.map(function (k, i) { return (i + 1) + ' ' + D.ORBIT_ABIL[k].name; }).join(', ') + '. Flak and the torpedo go where you tap; press the key twice to let the ship aim. ' +
  'The hull left at the drop window sets how the pods go in: ' + D.ORBIT_GRADES.map(function (g) { return g.name + (g.at ? ' (' + Math.round(g.at * 100) + '% or more)' : '') + ': ' + (g.scatter ? 'up to ' + g.scatter + ' m off the mark and ' + g.delay + ' s late' : 'on the mark') + (g.cp ? ', ' + (g.cp > 0 ? '+' : '') + g.cp + ' CP' : '') + (g.wake ? ', the camps wake ' + Math.abs(g.wake) + ' s ' + (g.wake > 0 ? 'later' : 'sooner') : ''); }).join('; ') + '. ' +
  'A pod hit in orbit sends its troopers down hurt; a carrier destroyed dumps every pod early. Destroy the capital ship for ' + D.ORBIT.capCp + ' more command points and ' + Math.round(D.ORBIT.capPay * 100) + '% more pay on a win. ' +
  'Autopilot (A) lets the crew fly until you steer, Skip lets them fly the rest at once, and Auto orbit, on the title screen or in the briefing, starts every run on Autopilot. A skirmish can leave the run out.</p>' +
  '<p><b>25. Forward operating bases.</b> Take a zone on a world and its panel on the Sector screen can build a base there, one a world, kept from tour to tour: ' +
  D.FOB.levels.map(function (l, i) { return (i ? 'a ' : 'an ') + l.name + ' (' + l.cost + ' RQ, pays ' + l.rq + ' RQ a day, ' + l.cp + ' more command points' + (l.heal && !(D.FOB.levels[i - 1] || {}).heal ? ', a field hospital: the wounded from drops there heal a day sooner' : '') + (l.gun ? ', a gun team that sets up a sentry gun where the squad lands' : '') + ')'; }).join(', then ') + '. ' +
  'Every other base standing makes a build or an upgrade cost ' + Math.round(D.FOB.grow * 100) + '% more. A base pays every day, waiting included, and every drop into hostile ground on its world launches from it, so no orbital run is needed; the briefing can set drops from a base to fly the orbital run anyway, for the capital ship\'s pay. ' +
  'Five worlds still have people: ' + D.WORLDS.filter(function (w) { return w.locals; }).map(function (w) { return w.locals.who + ' on ' + w.name; }).join(', ').replace(/, ([^,]*)$/, ', and $1') + '. A base there wins their goodwill, 0 to ' + D.FOB.max + ': a little every day, more from a bigger base, ' + D.FOB.win + ' for a won drop on their world and ' + D.FOB.freed + ' more when it is freed; Send aid (' + D.FOB.aidCost + ' RQ, once a day) adds ' + D.FOB.aidGood + ', and a lost drop there costs ' + D.FOB.loss + '. ' +
  D.FOB.tiers.slice(1).map(function (q, i) { return q.name + ' at ' + q.at + '. ' + Game.goodPerk(0, i + 1).replace(/Verdance/g, 'their world').replace(/the hill farmers/g, 'the locals'); }).join(' ') + '</p>' +
  '<p><b>Music and songs.</b> Music is off until you switch it on. With it on, the sector has its theme and every world its own, and a fight that heats up brings in a pulse. ' +
  'Songs, on the title screen, in the top bar of every screen and in the drop\'s top bar, lists every theme: press one to play it on every screen (that switches Music on), step through them with Previous and Next or the [ and ] keys, or choose Follow the world to let each world play its own again.</p>' +
  '<p><b>Saves.</b> The title screen has four save slots. A slot can be named, copied into an empty slot, written to a file, and read back in from that file. A file that is not a Steelfall campaign changes nothing.</p>' +
  '<p class="dim">Keys: 1 to 9 and 0 pick a call-in (Shift and the number makes it a priority), M uses a medipack, R or the wheel turns an air strike or the formation, Esc steps back, Space pauses, F changes speed, A hands fire control to the ship. Q Push, W Hold, E Screen, G Escort, Tab next trooper, C the whole squad, H everyone holds or pushes, Enter drops the pod. [ and ] step through the songs.</p>';

/* ------------------------------------------------------------------ rendering a screen */
function show(name) { S.screen = name; draw(); root.scrollTo(0, 0); }
function draw() {
  app.className = 'scr-' + S.screen;
  /* a modal can be a function, so it redraws with fresh numbers after a purchase made inside it */
  var keep = S.modal && S.modalDrawn === S.modal ? (document.querySelector('.mbox') || {}).scrollTop || 0 : 0;
  var det = document.querySelector('details.shut'); if (det) S.shutOpen = det.open;
  S.modalDrawn = S.modal;
  app.innerHTML = VIEW[S.screen]() + (S.modal ? '<div class="modal" data-act="closemodal"><div class="mbox' + (typeof S.modal === 'function' ? ' wide' : '') + '">' + (typeof S.modal === 'function' ? S.modal() : S.modal) + '<button data-act="closemodal" class="big">Close</button></div></div>' : '');
  if (keep && document.querySelector('.mbox')) document.querySelector('.mbox').scrollTop = keep;
  bg.style.display = S.screen === 'battle' || S.screen === 'orbit' ? 'none' : 'block';
  if (S.screen === 'battle') mountBattle();
  else if (S.screen === 'orbit') mountOrbit();
  musicSync();
}

/* ------------------------------------------------------------------ actions */
var ACT = {
  continue: function (d) {
    var n = +(d && d.n) || S.slot || 1, G = Game.load(store, n);
    if (!G) { toast('Slot ' + n + ' is empty or could not be read.'); draw(); return; }
    S.G = G; S.slot = n; S.naming = 0; S.world = Math.min(G.world, D.WORLDS.length - 1); S.tab = 'sector'; show('bridge');
  },
  'new': function (d) {
    var n = +(d && d.n) || Game.firstEmpty(store) || 1;
    if (Game.peek(store, n) && S.newArm !== n) { S.newArm = n; toast('This replaces the campaign in slot ' + n + '. Press again to confirm.'); setTimeout(function () { if (S.newArm === n) S.newArm = 0; }, 3500); return; }
    S.newArm = 0; S.naming = 0; S.slot = n;
    S.G = Game.newGame((Date.now() & 0x7fffffff) || 1); S.world = 0; S.tab = 'sector'; saveGame(); show('bridge');
  },
  /* the next tour, after a second press */
  tour: function () {
    var G = S.G, next = Game.tourName(Game.tourOf(G) + 1);
    if (!S.tourArm) { S.tourArm = true; toast('Press again to begin the ' + next.toLowerCase() + '.' + (openLeft(G) ? ' Zones still open on this tour are left behind.' : '')); setTimeout(function () { S.tourArm = false; }, 3500); return; }
    S.tourArm = false;
    var e = Game.newTour(G);
    if (e) { toast(e); return; }
    S.world = 0; saveGame(); toast(next + ': back to Verdance, every zone ' + Game.tourAdd(G.tour) + ' tiers harder than on the first tour.'); draw(); root.scrollTo(0, 0);
  },
  slotname: function (d) { S.naming = +d.n; draw(); var el = $('#slotname'); if (el) { el.focus(); el.select(); } },
  slotnameno: function () { S.naming = 0; draw(); },
  slotnameok: function (d) {
    var n = +(d && d.n) || S.naming, el = $('#slotname'), name = Game.cleanName(el ? el.value : '');
    if (!n) return;
    if (S.G && !S.G.skirmish && S.slot === n) S.G.label = name;      /* or the next save would put the old name back */
    var e = Game.renameSlot(store, n, name);
    S.naming = 0; toast(e || (name ? 'Slot ' + n + ' is now called ' + name + '.' : 'Slot ' + n + ' has no name now.')); draw();
  },
  slotcopy: function (d) {
    var n = +d.n, m = Game.firstEmpty(store);
    if (!m) { toast('Every slot is in use. Erase one, then copy again.'); return; }
    var e = Game.copySlot(store, n, m); toast(e || 'Copied into slot ' + m + '.'); draw();
  },
  slotfile: function (d) {
    var n = +d.n, text = store.getItem(Game.slotKey(n)), p = Game.peek(store, n);
    if (!text || !p) { toast('Slot ' + n + ' is empty.'); return; }
    var name = 'steelfall-slot-' + n + '-' + ((p.name || 'campaign').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'campaign') + '-day-' + p.day + '.json';
    /* inside a claude.ai artifact the viewer saves the file, after asking; elsewhere it is a plain download */
    if (root.claude && typeof root.claude.use === 'function') {
      root.claude.use('downloads').then(function (dl) {
        if (!dl) { S.dl = null; toast('Files cannot be saved in this view.'); draw(); return; }
        return dl.save({ filename: name, data: text }).then(function () { toast('Saved as ' + name + '.'); });
      }).catch(function (e) {
        var c = e && e.code;
        toast(c === 'declined' ? 'The file was not saved.' : c === 'rate_limited' ? 'A save is already waiting for an answer.' :
          c === 'host_unavailable' ? 'This app cannot save files. Open the game in a browser on a computer to save one.' : 'The file was not saved.');
      });
      return;
    }
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('Written to your downloads as ' + name + '.');
    } catch (e) { toast('This browser would not write the file.'); }
  },
  slotdel: function (d) {
    var n = +d.n;
    if (S.delArm !== n) { S.delArm = n; toast('Press Erase again to erase slot ' + n + ' for good.'); setTimeout(function () { if (S.delArm === n) S.delArm = 0; }, 3500); return; }
    S.delArm = 0; Game.erase(store, n);
    if (S.G && !S.G.skirmish && S.slot === n) S.G = null;
    toast('Slot ' + n + ' is empty.'); draw();
  },
  readfile: function () { var el = $('#impfile'); if (el) { el.value = ''; el.click(); } },
  skirmish: function () { S.G = Game.skirmish((Date.now() & 0xffff) + 1); show('skirmish'); },
  how: function () { S.modal = HOW; draw(); },
  songs: function () { S.modal = songsModal; draw(); songScroll(); },
  song: function (d) { songPick(d.k); },
  songprev: function () { songStep(-1); },
  songnext: function () { songStep(1); },
  songfollow: function () { S.set.song = null; MUS.gest = true; saveSet(); musicSync(); songRefresh(); songScroll(); toast('Follow the world: each world plays its own theme' + (S.set.music ? '.' : ' once Music is on.')); },
  songmute: function () { S.set.music = !S.set.music; MUS.gest = true; saveSet(); musicSync(); songRefresh(); toast(S.set.music ? 'Music on.' : 'Music off.'); },
  songlist: function () { var p = $('#songpop'); if (!p || (S.screen !== 'battle' && S.screen !== 'orbit')) return ACT.songs(); p.hidden = !p.hidden; if (!p.hidden) { p.innerHTML = songPanel(true); songScroll(); } },
  closemodal: function (d, el, ev) { if (ev && ev.target !== el && el.classList.contains('modal')) return; S.modal = null; PV.b = null; PV.cv = null; PV.subj = null; PV.stack = []; draw(); },
  pv: function (d) { pvOpen({ kind: d.k, id: d.id, tid: d.tid ? +d.tid : 0, ri: d.ri !== undefined ? +d.ri : undefined }); },
  pvgal: function () { if (S.modal !== pvGallery && S.modal !== pvModal) PV.stack = S.modal ? [S.modal] : []; PV.b = null; PV.subj = null; S.modal = pvGallery; draw(); },
  pvv: function (d) { if (!PV.subj) return; PV.vi = Math.max(0, Math.min(PV.list.length - 1, +d.i || 0)); if (!PV.subj.card) pvBuild(); draw(); },
  pvback: function () { PV.b = null; PV.cv = null; PV.subj = null; S.modal = PV.stack.pop() || null; draw(); },
  sound: function () { S.set.sound = !S.set.sound; saveSet(); draw(); if (S.set.sound) sound('alert'); },
  music: function () { S.set.music = !S.set.music; MUS.gest = true; saveSet(); draw(); toast(S.set.music ? 'Music on: the sector has its theme, and every world has its own.' : 'Music off.'); },
  autodrop: function () {
    S.set.autodrop = !S.set.autodrop; saveSet();
    if (S.screen === 'battle') { if (S.set.autodrop) autoDrop(); hud(true); } else draw();
    toast(S.set.autodrop ? 'Auto drop on: pods land on the suggested zones as soon as the battle opens.' : 'Auto drop off: you pick each landing zone.');
  },
  autodropnow: function () { autoDrop(); },
  autopush: function () {
    S.set.autopush = !S.set.autopush; saveSet();
    if (S.screen === 'battle') hud(true); else draw();
    toast(S.set.autopush ? 'Auto push on: a cleared zone pushes into new ground without asking, and a dead boss means clearing the field first.' : 'Auto push off: you choose at each cleared zone.');
  },
  /* Always push, on the card: switches Auto push on and answers this card now */
  autopushnow: function () { if (!S.b || !S.b.ask) return; S.set.autopush = true; saveSet(); autoPush(S.b); },
  recsort: function (d) { S.recSort = d.k; draw(); },
  recopen: function (d) { S.recOpen = S.recOpen === d.id ? null : d.id; draw(); },
  logopen: function (d) { S.logOpen = S.logOpen === +d.i ? null : +d.i; draw(); },
  dshort: function () { S.set.dshort = !S.set.dshort; saveSet(); draw(); root.scrollTo(0, 0); },
  recfile: function () {
    var G = S.G, name = 'steelfall-records-' + ((G.label || 'campaign').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'campaign') + '-day-' + G.day + '.csv';
    saveText(name, Game.recordsCsv(G), 'text/csv');
  },
  title: function () { saveGame(); show('title'); },
  tab: function (d) { S.tab = d.k; draw(); },
  barracks: function () { S.modal = null; S.tab = 'barracks'; show('bridge'); },
  world: function (d) { S.world = +d.i; draw(); },
  wait: function () {
    var a = Game.wait(S.G), xc = a.trained.filter(function (x) { return /^cross-trained/.test(x.text); }), dr = a.trained.filter(function (x) { return /^drilled/.test(x.text); });
    saveGame();
    toast('Day ' + S.G.day + '. The weather has turned.' + (a.fob ? ' ' + (a.fob.n > 1 ? 'The ' + a.fob.n + ' bases' : 'The base') + ' paid ' + a.fob.rq + ' RQ.' + fobUps(a.fob) : '') + (dr.length ? ' ' + count(dr.length, 'trooper') + ' drilled.' : '') + (xc.length ? ' ' + xc.map(function (x) { return x.name + ' ' + x.text; }).join('. ') + '.' : '') +
      (a.hired.length ? ' Auto hire: ' + a.hired.join(', ') + '.' : '') + (a.equipped.length ? ' Auto equip: ' + count(a.equipped.length, 'trooper') + ' equipped.' : '') + (a.augmented.length ? ' Auto augment: ' + count(a.augmented.length, 'trooper') + ' fitted.' : '') +
      (a.bought && a.bought.length ? ' Auto purchase: ' + count(a.bought.length, 'upgrade') + ' bought.' : '') + (a.promoted.length ? ' Auto promote: ' + a.promoted.map(function (x) { return x.name + ', ' + x.text; }).join('; ') + '.' : '') + (a.upgraded.length ? ' Auto upgrade: ' + count(a.upgraded.length, 'trooper') + ' upgraded.' : ''));
    draw();
  },
  recruit: function (d) { var e = Game.recruit(S.G, +d.i); if (e) toast(e); saveGame(); draw(); },
  dismiss: function (d) {
    if (S.disArm !== d.id) { S.disArm = d.id; toast('Press Dismiss again to send this trooper home for good.'); return; }
    S.disArm = null; var e = Game.dismiss(S.G, +d.id); if (e) toast(e); saveGame(); draw();
  },
  buy: function (d) { var e = Game.buy(S.G, d.id); if (e) toast(e); else { var ev = Game.upEvo(S.G, d.id), l = Game.upLvl(S.G, d.id); if (ev && l % 5 === 0) toast(D.UPGRADES[d.id].name + ' evolved: ' + ev + '.'); sound('buy'); } saveGame(); draw(); },
  unlock: function (d) { var e = Game.unlock(S.G, d.id); if (e) toast(e); saveGame(); draw(); },
  fevo: function (d) { var e = Game.fevoBuy(S.G, d.id); if (e) toast(e); else { toast(D.UPGRADES[d.id].name + ' evolved: ' + D.FIT_EVO[d.id][Game.fevo(S.G, d.id) - 1][0] + '.'); sound('lvl'); } saveGame(); draw(); },
  cupbuy: function (d) {
    var G = S.G, e = Game.cupBuy(G, d.id), L = Game.cupLvl(G, d.id), k = D.CUP.evo.indexOf(L);
    if (e) toast(e); else { toast(D.SUPPORT[d.id].name + ' is level ' + L + '.' + (k >= 0 ? ' Evolved: ' + D.SUPPORT_EVO[d.id][k][0] + ', ' + D.SUPPORT_EVO[d.id][k][1] + '.' : '')); sound('buy'); }
    saveGame(); draw();
  },
  plan: function (d) { if (eventGate(function () { ACT.plan(d); })) return; var w = D.WORLDS[S.world]; S.zone = w.zones[+d.z]; S.faction = w.faction; S.pod = []; S.res = []; S.aid = []; S.modal = null; ACT.autofill(); show('brief'); },
  /* the same zone again, straight from a lost debrief or from the advice list */
  retry: function () {
    if (!S.zone) return;
    if (S.screen !== 'brief' && eventGate(function () { ACT.retry(); })) return;
    if (S.zone.type === 'endless' && !S.G.skirmish) S.zone = Game.endlessZone(S.G, S.zone.wi);      /* today's weather */
    if (S.G.skirmish) { S.modal = null; return ACT.skplan(); }
    if (S.screen === 'brief') { S.modal = null; return draw(); }
    S.pod = []; S.res = []; S.aid = []; S.modal = null; ACT.autofill(); show('brief');
  },
  endless: function () { if (eventGate(function () { ACT.endless(); })) return; var w = D.WORLDS[S.world]; S.zone = Game.endlessZone(S.G, S.world); S.faction = w.faction; S.pod = []; S.res = []; S.aid = []; S.modal = null; ACT.autofill(); show('brief'); },
  ways: function (d) { var w = D.WORLDS[S.world]; S.zone = w.zones[+d.z]; S.faction = w.faction; S.modal = waysModal(S.zone, S.faction); draw(); },
  waysbrief: function () { S.modal = waysModal(S.zone, S.faction); draw(); },
  aid: function (d) {
    var picks = Game.aidPicks(S.G, S.zone), i = S.aid.indexOf(d.id);
    if (i >= 0) S.aid.splice(i, 1);
    else { if (S.aid.length >= picks) S.aid.shift(); S.aid.push(d.id); }
    /* losing the extra seat can leave one trooper too many in the pod */
    var G = S.G;
    while (S.pod.length && !packNow()) S.pod.pop();
    draw();
  },
  diff: function (d) { Game.setDiff(S.G, d.v); saveGame(); toast('Difficulty: ' + D.DIFF[S.G.diff].name + '.'); draw(); },
  fob: function (d) {
    var G = S.G, wi = +d.i, lv = Game.fobLvl(G, wi), e = Game.fobBuild(G, wi), w = D.WORLDS[wi];
    if (e) toast(e + '.');
    else { toast(lv ? 'The base on ' + w.name + ' is a ' + D.FOB.levels[lv].name + ' now.' : 'An ' + D.FOB.levels[0].name + ' stands on ' + w.name + ' now. Drops there launch from it' + (w.locals ? ', and ' + w.locals.who + ' are watching.' : '.')); saveGame(); }
    draw();
  },
  fobaid: function (d) {
    var G = S.G, wi = +d.i, g0 = Game.goodOf(G, wi), t0 = Game.goodTier(G, wi), e = Game.fobAid(G, wi);
    if (e) toast(e + '.');
    else { var ti = Game.goodTier(G, wi); toast('Aid went out to ' + D.WORLDS[wi].locals.who + ': goodwill ' + g0 + ' to ' + Game.goodOf(G, wi) + '.' + (ti > t0 ? ' They are ' + D.FOB.tiers[ti].name + ' now. ' + Game.goodPerk(wi, ti) : '')); saveGame(); }
    draw();
  },
  fobfly: function () {
    S.G.fobFly = !S.G.fobFly;
    toast(S.G.fobFly ? 'Drops from a base fly the orbital run first, for the capital ship\'s pay.' : 'Drops on a world with a base launch from it: no orbital run.');
    saveGame(); draw();
  },
  calm: function () { var e = Game.calm(S.G); if (e) toast(e); else toast('Threat is down to ' + S.G.threat + '.'); saveGame(); draw(); },
  evwho: function (d) { S.evWho = S.evWho || {}; S.evWho[d.key] = +d.id; draw(); },
  decide: function (d) { var e = Game.decide(S.G, +d.i, +d.id); if (e) toast(e + '.'); saveGame(); draw(); },
  evclose: function () { S.G.eventDone = null; saveGame(); draw(); },
  evgo: function () { var go = S.evGo; S.evOk = evKey(S.G); S.evGo = null; S.modal = null; if (go) go(); else draw(); },
  sheet: function (d) { S.modal = sheetModal(+d.id); S.shutOpen = false; draw(); },
  attr: function (d) { var t = Game.byId(S.G, +d.id), e = t ? Game.raise(t, d.k) : 'Gone'; if (e) toast(e + '.'); saveGame(); draw(); },
  feat: function (d) { var t = Game.byId(S.G, +d.id), e = t ? Game.takeFeat(t, d.f) : 'Gone'; if (e) toast(e + '.'); else toast(t.name + ' takes ' + D.FEATS[d.f].name + '.'); saveGame(); draw(); },
  spend: function (d) { var t = Game.byId(S.G, +d.id); if (t) { Game.autoBuild(t); toast('Chosen for ' + t.name + '.'); } saveGame(); draw(); },
  autohire: function () {
    var G = S.G, list = Game.setAutoHire(G, !G.autoHire);
    toast(G.autoHire ? 'Auto hire is on' + (list.length ? '. Hired: ' + list.join(', ') : '. Nobody to hire right now') + '.' : 'Auto hire is off.');
    saveGame(); draw();
  },
  autoequip: function () {
    var G = S.G, list = Game.setAutoEquip(G, !G.autoEquip);
    toast(G.autoEquip ? 'Auto equip is on' + (list.length ? ', and equipped ' + count(list.length, 'trooper') + ' now' : '') + '.' : 'Auto equip is off.');
    saveGame(); draw();
  },
  autopromo: function () {
    var G = S.G, list = Game.setAutoPromote(G, !G.autoPromo);
    toast(G.autoPromo ? 'Auto promote is on' + (list.length ? '. ' + list.map(function (a) { return a.name + ', ' + a.text; }).join('. ') : '. Nobody is ready for a commission right now') + '.' : 'Auto promote is off.');
    saveGame(); draw();
  },
  autobuy: function () {
    var G = S.G, list = Game.setAutoBuy(G, !G.autoBuy);
    toast(G.autoBuy ? 'Auto purchase is on' + (list.length ? ', and bought ' + count(list.length, 'upgrade') + ' now' : '') + (G.buySave ? '. Saving for ' + G.buySave.name + ', ' + G.buySave.cost + ' RQ' : '') + '.' : 'Auto purchase is off.');
    saveGame(); draw();
  },
  buyall: function () { S.modal = buyAllModal; draw(); },
  buyallgo: function () {
    var G = S.G, done = Game.buyAll(G), tot = done.reduce(function (s, a) { return s + a.cost; }, 0);
    S.modal = null; saveGame(); draw();
    toast(done.length ? 'Bought ' + count(done.length, 'upgrade') + ' for ' + tot + ' RQ.' : 'Nothing was bought.');
  },
  buypri: function () { S.modal = buyPriModal; draw(); },
  bpri: function (d) { var o = D.BUY_PRI_ORDER, p = Game.buyPri(S.G, d.key); Game.setBuyPri(S.G, d.key, o[(o.indexOf(p) + 1) % o.length]); saveGame(); draw(); },
  bprisel: function (d) { Game.setBuyPri(S.G, d.key, d.p); saveGame(); draw(); },
  bprireset: function () { S.G.buyPri = {}; saveGame(); draw(); toast('Every priority is back to the start.'); },
  autoup: function () {
    var G = S.G, list = Game.setAutoUpgrade(G, !G.autoUp);
    toast(!G.autoUp ? 'Auto upgrade is off.' : G.autoBuy ? 'Auto upgrade is on. Gear and up-armor take their turn in the Auto purchase line' + (list.length ? ', and ' + count(list.length, 'upgrade') + ' were bought now' : '') + '.' :
      'Auto upgrade is on' + (list.length ? ', and upgraded ' + count(list.length, 'trooper') + ' now' : '. Nothing to buy above ' + T.autoUpKeep + ' RQ right now') + '.');
    saveGame(); draw();
  },
  autoaug: function () {
    var G = S.G, list = Game.setAutoAug(G, !G.autoAug);
    toast(G.autoAug ? 'Auto augment is on' + (list.length ? ', and fitted ' + count(list.length, 'trooper') + ' now' : '') + '.' : 'Auto augment is off.');
    saveGame(); draw();
  },
  drills: function () { var G = S.G; Game.setDrills(G, !Game.drillOn(G)); toast(Game.drillOn(G) ? 'Shipboard drills are on.' : 'Shipboard drills are off. Cross-training courses still run.'); saveGame(); draw(); },
  cross: function (d) { S.tab = 'barracks'; S.modal = crossBay(+d.id); if (S.screen === 'debrief') S.screen = 'bridge'; draw(); },
  crossgo: function (d) {
    var e = Game.crossStart(S.G, +d.id, d.k), t = Game.byId(S.G, +d.id);
    if (e) toast(e + '.'); else { toast(t.name + ' starts the ' + D.CLASSES[d.k].name + ' course: ' + T.crossDays + ' days aboard.'); sound('buy'); }
    saveGame(); draw();
  },
  crossstop: function (d) { var e = Game.crossStop(S.G, +d.id); toast(e ? e + '.' : 'Course stopped. The fee is not refunded.'); saveGame(); draw(); },
  medbuy: function (d) {
    var e = Game.medBuy(S.G, +d.id), t = Game.byId(S.G, +d.id);
    if (e) toast(e + '.'); else { toast(t.name + ' carries ' + count(t.meds, 'medipack') + '.'); sound('buy'); }
    saveGame(); draw();
  },
  usemed: function (d) {
    var b = S.b, u = b && Sim.unitOf(b, +d.id), why = b ? Sim.medWhy(b, u) : 'Not now';
    if (why || !Sim.useMed(b, u)) toast((why || 'No medipack to use') + '.');
    hud(true);
  },
  usemedsel: function () { medNow(); },
  uparmor: function (d) {
    var e = Game.upArmor(S.G, +d.id), t = Game.byId(S.G, +d.id);
    if (e) toast(e + '.'); else { toast(t.name + ': ' + Game.uaName(t.ua) + '. ' + Game.uaText(t.ua) + '.'); sound('buy'); }
    saveGame(); draw();
  },
  autolvl: function () {
    var G = S.G, list = Game.setAuto(G, !Game.autoOn(G));
    toast(Game.autoOn(G) ? 'Auto level up is on' + (list.length ? ', and chose for ' + count(list.length, 'trooper') + ' now' : '') + '.' : 'Auto level up is off. You choose from now on.');
    saveGame(); draw();
  },
  hand: function (d) {
    var t = Game.byId(S.G, +d.id); if (!t) return;
    var list = Game.setHand(S.G, t.id, d.v === '1');
    toast(t.hand ? t.name + ' is built by hand from now on.' : 'Auto level up chooses for ' + t.name + ' again' + (list.length ? ': ' + list[0].text : '') + '.');
    saveGame(); draw();
  },
  spendall: function () { var n = Game.spendAll(S.G); toast('Chosen for ' + count(n, 'trooper') + '.'); saveGame(); draw(); },
  retrain: function (d) {
    if (S.reArm !== d.id) { S.reArm = d.id; toast('Press Retrain again to take back every point and feat.'); setTimeout(function () { S.reArm = null; }, 3500); return; }
    S.reArm = null;
    var e = Game.retrain(S.G, +d.id); if (e) toast(e + '.'); else if (Game.autoOn(S.G)) toast('Every point and feat is back to choose. Auto level up leaves this trooper to you until you press Back to auto level up.'); saveGame(); draw();
  },
  augs: function (d) { S.tab = 'barracks'; S.modal = augBay(+d.id); if (S.screen === 'debrief') S.screen = 'bridge'; draw(); },
  gear: function (d) { S.tab = 'barracks'; S.modal = gearBay(+d.id); if (S.screen === 'debrief') S.screen = 'bridge'; draw(); },
  gearbuy: function (d) { var e = Game.gearBuy(S.G, +d.id, d.k); if (e) toast(e); else { toast(D.GEAR[d.k].name + ' fitted.'); sound('buy'); } saveGame(); draw(); },
  gearup: function (d) {
    var e = Game.gearUp(S.G, +d.id, d.slot), t = Game.byId(S.G, +d.id), it = t && t.gear && t.gear[d.slot];
    if (e) toast(e); else { if (it && it.l % 5 === 0) toast(D.GEAR[it.k].name + ' evolved: ' + Game.gearEvo(it) + '.'); sound(it && it.l % 5 === 0 ? 'lvl' : 'buy'); }
    saveGame(); draw();
  },
  gearoff: function (d) { var e = Game.gearOff(S.G, +d.id, d.slot); if (e) toast(e); saveGame(); draw(); },
  gearfit: function (d) { var e = Game.gearFit(S.G, +d.id, +d.i); if (e) toast(e); else sound('buy'); saveGame(); draw(); },
  fit: function (d) { if (!d.aug) return; var e = Game.fit(S.G, +d.id, d.aug); if (e) toast(e); else toast(D.AUGMENTS[d.aug].name + ' fitted.'); saveGame(); draw(); },
  unfit: function (d) { var e = Game.unfit(S.G, +d.id, d.aug); if (e) toast(e); saveGame(); draw(); },
  commission: function (d) {
    var t = Game.byId(S.G, +d.id), e = Game.commission(S.G, +d.id);
    var fx = e ? [] : Game.autoLevel(S.G, t.id);
    if (e) toast(e); else toast(t.name + ' is now a ' + D.OFFICER[t.off].name + ' with ' + Game.augSlots(t) + ' augment slots.' + (D.OFFICER[t.off].cp ? ' ' + D.OFFICER[t.off].text : '') + (fx.length ? ' Auto level up: ' + fx[0].text + '.' : ''));
    saveGame(); draw();
  },
  sk: function (d) { S.sk[d.k] = d.k === 'tier' ? +d.v : d.v; draw(); },
  skplan: function () {
    var k = S.sk; S.zone = { id: 'sk', name: 'Skirmish: ' + D.ENVS[k.env].name, env: k.env, type: k.type, tier: k.tier };
    S.G.weather.sk = k.weather; S.faction = k.faction; S.pod = []; S.res = []; S.aid = []; ACT.autofill(); show('brief');
  },
  back: function () { show(S.G.skirmish ? 'skirmish' : 'bridge'); },
  slot: function (d) {
    var G = S.G, i = G.slots.indexOf(d.id);
    if (i >= 0) G.slots.splice(i, 1);
    else if (G.slots.length >= Game.slotCap(G)) return toast('The ship can keep ' + Game.slotCap(G) + ' call-ins ready. Drop one first.');
    else G.slots.push(d.id);
    draw();
  },
  topod: function (d) {
    var id = +d.id, G = S.G, i = S.pod.indexOf(id);
    if (i >= 0) S.pod.splice(i, 1);
    else {
      var t = Game.byId(G, id);
      if (!packNow([t])) return toast(Game.pods(G) > 1 ? 'The pods are full.' : 'The pod is full.');
      S.res = S.res.filter(function (q) { return q !== id; }); S.pod.push(id);
    }
    draw();
  },
  tores: function (d) {
    var id = +d.id, i = S.res.indexOf(id);
    if (i >= 0) S.res.splice(i, 1);
    else {
      if (S.res.length >= Game.resCap(S.G)) return toast('The reserve rail is full.');
      S.pod = S.pod.filter(function (q) { return q !== id; }); S.res.push(id);
    }
    draw();
  },
  clearload: function () { S.pod = []; S.res = []; draw(); },
  autofill: function () {
    var G = S.G, z = S.zone, wxKey = G.weather[z.id], cap = seatsNow(), seats = 0, haveMed = false;
    var fit = G.roster.filter(function (t) { return t.out <= 0; }).map(function (t) { var h = hints(t, z, wxKey, S.faction); return { t: t, s: h.good.length - h.bad.length * 1.3 + t.lvl * 0.3 }; });
    fit.sort(function (a, b) { return b.s - a.s; });
    S.pod = []; S.res = [];
    var med = fit.filter(function (f) { return f.t.cls === 'medic'; })[0];
    if (med && cap >= 4) { S.pod.push(med.t.id); seats = 1; haveMed = true; }
    fit.forEach(function (f) {
      if (S.pod.indexOf(f.t.id) >= 0) return;
      var sl = D.CLASSES[f.t.cls].slots;
      if (f.t.cls === 'medic' && haveMed && seats + 1 < cap) { if (S.res.length < Game.resCap(G)) S.res.push(f.t.id); return; }
      if (seats + sl <= cap && packNow([f.t])) { S.pod.push(f.t.id); seats += sl; }
      else if (S.res.length < Game.resCap(G) && sl === 1) S.res.push(f.t.id);
    });
    if (S.screen === 'brief') draw();
  },
  launch: function () {
    var G = S.G;
    if (!S.pod.length) return toast('Put at least one trooper in the pod.');
    if (eventGate(function () { ACT.launch(); })) return;
    var all = podList(), packs = packNow() || [all], res = S.res.map(function (id) { return Game.byId(G, id); });
    var spec = Game.spec(G, S.zone, S.faction, packs[0], res, G.slots.slice(), S.aid, packs.slice(1));
    if (G.skirmish) spec.seed = (Date.now() & 0x7fffffff) || 1;
    if (orbitDueNow()) startOrbit(spec); else startBattle(spec);
  },
  /* battle */
  pause: function () { S.paused = !S.paused; if (S.screen === 'orbit') ohud(); else hud(true); },
  speed: function () { S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : 1; S.set.speed = S.speed; saveSet(); if (S.screen === 'orbit') ohud(); else hud(true); },
  /* the orbital run */
  oab: function (d) { oAbility(d.id); },
  oauto: function () { if (!S.o || S.o.phase !== 'run') return; S.o.auto = !S.o.auto; toast(S.o.auto ? 'Autopilot on: the crew steers and fires the ship\'s systems. Steer to take the helm back.' : 'Autopilot off: you have the helm.'); ohud(); },
  oskip: function () { if (!S.o || S.o.phase !== 'run') return; Space.finish(S.o); otick(0); },
  ocancel: function () { S.oui.arm = null; ohud(); },
  odrop: function () {
    if (!S.o || S.o.phase !== 'done') return;
    var spec = S.ospec;
    spec.orbit = S.o.res;
    S.o = null; S.ospec = null;
    startBattle(spec);
  },
  autoorbit: function () {
    S.set.autoorbit = !S.set.autoorbit; saveSet();
    if (S.screen === 'orbit' && S.o) { if (S.o.phase === 'run') S.o.auto = S.set.autoorbit; ohud(); } else draw();
    toast(S.set.autoorbit ? 'Auto orbit on: the crew flies every orbital run. Steer or press A to take the helm.' : 'Auto orbit off: you fly the orbital run.');
  },
  stance: function () { var b = S.b; if (!b || !b.landed || b.extractT >= 0) return; Sim.setStance(b, squadOrder(b) === 'hold' ? 'advance' : 'hold'); S.ui.arm = null; hud(true); },
  /* posts and orders */
  ord: function (d) {
    var b = S.b, sel = liveSel(), why = '';
    if (!b || !sel.length) return;
    if (d.id === 'escort') {
      S.ui.arm = S.ui.arm === 'escort' ? null : 'escort'; S.ui.sid = null; hud(true); return;
    }
    S.ui.arm = null;
    sel.forEach(function (id) { why = Sim.order(b, id, d.id) || why; });
    if (why) toast(why + '.');
    hud(true);
  },
  ordall: function () { var b = S.b; if (!b) return; S.ui.sel = roster(b).filter(function (id) { return canPick(b, id); }); S.ui.arm = null; hud(true); },
  ordclear: function () { S.ui.sel = []; S.ui.arm = null; hud(true); },
  sqsel: function (d, el, ev) { pickTrooper(+d.id, S.touch || (ev && (ev.shiftKey || ev.ctrlKey))); },
  form: function (d) { var b = S.b; if (!b || b.phase !== 'deploy') return; Sim.formation(b, d.id); hud(true); },
  formlast: function () {
    var b = S.b; if (!b || b.phase !== 'deploy') return;
    if (!Sim.loadPlan(b, S.G.form)) toast('Nobody in this pod has posts from an earlier drop.');
    hud(true);
  },
  auto: function () { S.auto = !S.auto; S.set.auto = S.auto; saveSet(); hud(true); },
  extract: function () {
    var b = S.b; if (!b || b.phase !== 'fight' || !b.landed || b.extractT >= 0) return;
    if (b.type === 'endless' && b.survived < T.endlessMin) return toast('Extraction opens after wave ' + T.endlessMin + '. Waves beaten: ' + b.survived + '.');
    if (Date.now() > S.extractArm) { S.extractArm = Date.now() + 3000; toast(b.type === 'endless' ? 'Press Extract again to lift out with ' + count(b.survived, 'wave') + ' beaten.' : b.bossDown ? 'Press Extract again to lift out. The zone is already won.' : 'Press Extract again to abort the drop.'); hud(true); return; }
    Sim.extract(b); S.ui.sid = null; hud(true);
  },
  sup: function (d) { pickSupport(d.id); },
  bosswin: function () { if (S.b) { Sim.answer(S.b, false); hud(true); } },
  bossclear: function () { if (S.b) { Sim.answer(S.b, true); toast('Clearing the field. The win is already yours.'); hud(true); } },
  growwin: function () { if (S.b) { Sim.answer(S.b, false); hud(true); } },
  growpush: function () { if (S.b) { Sim.answer(S.b, true); toast('Pushing into new ground. The win is already yours.'); hud(true); } },
  rot: function () {
    var b = S.b;
    if (b && b.phase === 'deploy') { if (b.lzs.length) return; if (S.ui.lz) { b.face += Math.PI / 12; S.ui.faceManual = true; hud(true); } else toast('Set the landing zone on the map first.'); return; }
    S.ui.ang = (S.ui.ang || 0) + Math.PI / 6; S.ui.angManual = true;
  },
  fire: function () { if (S.b && S.b.phase === 'deploy') dropNow(); else if (S.ui.mx !== undefined) commit(S.ui.mx, S.ui.my); },
  cancel: function () { S.ui.sid = null; hud(true); },
  suggest: function () { var b = S.b; if (b && b.phase === 'deploy') { var p = Sim.suggestLZ(b); pinLZ(p.x, p.y); if (R.canPan()) R.center(p.x, p.y); hud(true); } },
  debrief: function () {
    var G = S.G, b = S.b;
    if (G.skirmish) {
      G.last = G.last || {};
      if (b.result === 'won') delete G.last[S.zone.id]; else G.last[S.zone.id] = Sim.summary(b);
      S.report = { result: b.result, zone: S.zone.name, kills: b.kills, time: Math.round(b.t), rq: 0, bonus: 0, medsUsed: b.stats.meds || 0, droneFetch: b.stats.droneFetch || 0, endless: b.type === 'endless', waves: b.survived || 0, lines: Sim.report(b).map(function (r) {
        var t = Game.byId(G, r.id); return { id: t.id, name: t.name, cls: t.cls, lvl: t.lvl, off: t.off || 0, kills: r.kills, dealt: r.dealt, healed: r.healed, revived: r.revived, svcAdd: r.svcAdd || 0, flvl: r.flvl, xp: 0, status: r.downed ? 'wounded' : 'ok', days: 1 };
      }) };
      S.report.orbit = b.orbit ? { k: b.orbit.k, name: b.orbit.name, hull: b.orbit.hull, capital: !!b.orbit.capital, capName: b.orbit.capName || '' } : null;
      var mv = b.result === 'won' ? Sim.mvp(b) : null;
      if (mv) { S.report.mvp = { id: mv.tr.id, name: mv.name }; S.report.lines.forEach(function (l) { if (l.id === mv.tr.id) l.mvp = true; }); }
    } else { S.report = Game.finish(G, S.zone, b); saveGame(); S.world = Math.min(S.world, G.world); if (S.report.newWorld) S.world = G.world; }
    S.b = null; show('debrief');
    if (S.report.sector || S.report.liberated) fanfare(true);
  },
  afterdebrief: function () { if (S.G.skirmish) { S.G = Game.skirmish((Date.now() & 0xffff) + 1); show('skirmish'); } else { S.tab = 'sector'; show('bridge'); } }
};

/* write a text file: inside a claude.ai artifact the viewer saves it, after asking; elsewhere it is a plain download */
function saveText(name, text, type) {
  if (root.claude && typeof root.claude.use === 'function') {
    root.claude.use('downloads').then(function (dl) {
      if (!dl) { S.dl = null; toast('Files cannot be saved in this view.'); return; }
      return dl.save({ filename: name, data: text }).then(function () { toast('Saved as ' + name + '.'); });
    }).catch(function (e) {
      var c = e && e.code;
      toast(c === 'declined' ? 'The file was not saved.' : c === 'rate_limited' ? 'A save is already waiting for an answer.' :
        c === 'host_unavailable' ? 'This app cannot save files. Open the game in a browser on a computer to save one.' : 'The file was not saved.');
    });
    return;
  }
  try {
    var url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('Written to your downloads as ' + name + '.');
  } catch (e) { toast('This browser would not write the file.'); }
}

/* every pod on a suggested landing zone, one after another, with the formation the squad already has */
function autoDrop() {
  var b = S.b, n = 0;
  while (b && b.phase === 'deploy' && n++ < 8) { var p = Sim.suggestLZ(b); pinLZ(p.x, p.y); dropNow(true); }
}

/* ------------------------------------------------------------------ battle */
function startBattle(spec) {
  S.b = Sim.create(spec);
  S.ui = {}; S.acc = 0; S.autoT = 0; S.hudT = 0; S.ended = false; S.endT = 0; S.paused = false; S.extractArm = 0;
  S.speed = S.set.speed || 1; S.auto = !!S.set.auto;
  S.ui.sel = []; S.sqSig = '';
  show('battle');
  if (S.set.autodrop) autoDrop();
}

/* ------------------------------------------------------------------ the orbital run */
/* a drop into hostile ground starts in orbit: a zone not yet taken on a world not yet freed, or a skirmish that asks for it */
function orbitDueNow() {
  var G = S.G, z = S.zone;
  if (!G || !z) return false;
  return G.skirmish ? S.sk.orbit !== 'off' && z.type !== 'endless' : Game.orbitDue(G, z);
}
function startOrbit(spec) {
  var pods = [spec.squad.length].concat((spec.wings || []).map(function (w) { return w.length; }));
  S.ospec = spec;
  S.o = Space.create({ seed: spec.seed, faction: spec.faction, tier: spec.tier, pods: pods, env: spec.env, auto: !!S.set.autoorbit });
  S.oui = { arm: null }; S.oacc = 0; S.hudT = 0; S.oend = false; S.paused = false; S.speed = S.set.speed || 1;
  show('orbit');
}
function mountOrbit() {
  var s = S.o, cv = $('#space');
  if (!s || !cv) return;
  SV.attach(cv); SV.begin(s);
  $('#oname').textContent = 'Orbital run: ' + (S.zone ? S.zone.name : '');
  $('#oabs').innerHTML = D.ORBIT_ORDER.map(function (id, i) {
    var A = D.ORBIT_ABIL[id];
    return '<button data-act="oab" data-id="' + id + '" id="oab-' + id + '" class="supb cat-orbital" title="' + esc(A.text) + (A.aim ? ' Press ' + (i + 1) + ' twice to let the ship aim it.' : '') + '"><span class="key">' + (i + 1) + '</span><b>' + A.name + '</b><small></small><i class="cool"></i></button>';
  }).join('');
  if (S.ro) S.ro.disconnect();
  if (root.ResizeObserver) { S.ro = new root.ResizeObserver(function () { if (S.screen === 'orbit' && cv.isConnected) SV.layout(); }); S.ro.observe(cv); }
  cv.addEventListener('pointerdown', oDown); cv.addEventListener('pointermove', oMove); cv.addEventListener('pointerup', oUp); cv.addEventListener('pointercancel', oUp);
  cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') S.oui.mx = undefined; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); S.oui.arm = null; ohud(); });
  if (S.oend) oCard();
  ohud();
}
function oPos(e) { var q = evPos(e); return SV.toWorld(q.x, q.y); }
function oDown(e) {
  var s = S.o, p, id, why;
  if (!s || s.phase !== 'run') return;
  p = oPos(e); S.oui.mx = p.x; S.oui.my = p.y;
  if (S.oui.arm) {
    id = S.oui.arm; S.oui.arm = null;
    why = Space.use(s, id, p.x, p.y);
    if (why) toast(D.ORBIT_ABIL[id].name + ': ' + why + '.');
    ohud(); return;
  }
  S.oui.down = true; oSteer(p.y);
  try { e.target.setPointerCapture(e.pointerId); } catch (er) {}
}
function oMove(e) { if (!S.o) return; var p = oPos(e); S.oui.mx = p.x; S.oui.my = p.y; if (S.oui.down && !S.oui.arm && S.o.phase === 'run') oSteer(p.y); }
function oUp() { S.oui.down = false; }
/* steering takes the helm from the autopilot */
function oSteer(y) {
  var s = S.o;
  if (!s || s.phase !== 'run') return;
  if (s.auto) { s.auto = false; toast('You have the helm. A gives it back to the autopilot.'); }
  Space.steer(s, y); ohud();
}
/* a system: the plain ones fire at once; an aimed one waits for a tap, or aims itself on a second press */
function oAbility(id) {
  var s = S.o, A = D.ORBIT_ABIL[id], why, p;
  if (!s || !A || s.phase !== 'run') return;
  why = Space.canUse(s, id);
  if (why) { toast(A.name + ': ' + why + '.'); return; }
  if (A.aim && S.oui.arm !== id) { S.oui.arm = id; ohud(); return; }
  if (A.aim) {
    p = Space.aimFor(s, id);
    if (!p) { toast(A.name + ': nothing in reach to aim at. Tap where it should go.'); return; }
    Space.use(s, id, p.x, p.y); S.oui.arm = null;
  } else Space.use(s, id);
  ohud();
}
function otick(dt) {
  var s = S.o, n = 0;
  if (!s) return;
  if (s.phase === 'run' && !S.paused) {
    S.oacc += dt * S.speed;
    while (S.oacc >= D.ORBIT.step && n++ < 14) { Space.step(s, D.ORBIT.step); S.oacc -= D.ORBIT.step; if (s.phase !== 'run') break; }
    if (n >= 14) S.oacc = 0;
  }
  if (s.phase === 'done' && !S.oend) { S.oend = true; S.oui.arm = null; S.paused = false; oCard(); }
  S.hudT -= dt;
  if (S.hudT <= 0) { S.hudT = 0.1; ohud(); }
}
/* the result card: the grade, what it does to the drop, and the way down */
function oCard() {
  var s = S.o, r = s && s.res, el = $('#ocard');
  if (!r || !el) return;
  el.innerHTML = '<div class="vic">Orbital run</div><h1 class="og-' + r.k + '">' + r.name + '</h1><p>' + esc(r.text) + '</p>' +
    '<ul class="olines">' + Space.lines(r).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
    '<p class="dim">' + (r.dead ? 'The carrier was destroyed and its pods went out early. ' : 'The carrier came through with ' + r.hull + '% of its hull. ') + count(r.kills, 'hostile') + ' destroyed, ' + count(r.escLost, 'escort') + ' lost.</p>' +
    '<button data-act="odrop" class="big">Begin the drop</button>';
  el.hidden = false;
  ohud();
}
function ohud() {
  var s = S.o, el = $('#oabs'), c, hf, sf, g, left, h, i, k, band, lat;
  if (!s || S.screen !== 'orbit' || !el) return;
  c = s.car; hf = Math.max(0, c.hp / c.max); sf = Math.min(1, c.sh / c.shMax); g = s.res ? D.ORBIT_GRADES.filter(function (q) { return q.k === s.res.k; })[0] : Space.grade(hf);
  left = Math.max(0, Math.ceil((s.L - c.x) / D.ORBIT.spd));
  $('#otxt').textContent = s.phase !== 'run' ? g.name + '. ' + (s.res ? Space.lines(s.res)[0] : '') :
    (S.oui.arm ? 'Tap where the ' + D.ORBIT_ABIL[S.oui.arm].name.toLowerCase() + ' goes, or press ' + (D.ORBIT_ORDER.indexOf(S.oui.arm) + 1) + ' again to let the ship aim it.' :
      (s.auto ? 'Autopilot flying. ' : '') + 'Drop window in ' + left + ' s. ' + (s.auto ? 'Steer to take the helm.' : 'Steer with W and S, or tap a lane. Keep out of the red.'));
  h = '<span>Hull</span><i class="hb' + (hf < 0.4 ? ' low' : hf < 0.7 ? ' mid' : '') + '"><em style="width:' + Math.round(hf * 100) + '%"></em></i>' +
    '<span>Shield</span><i class="sb"><em style="width:' + Math.round(sf * 100) + '%"></em></i><span>Pods</span><span class="opods">';
  for (i = 0; i < c.pods.length; i++) { k = c.pods[i].hp / c.pods[i].max; h += '<b class="' + (k <= 0 ? 'gone' : k < 0.35 ? 'low' : k < 0.7 ? 'mid' : '') + '" title="Pod ' + (i + 1) + ': ' + c.pods[i].n + ' aboard, ' + Math.round(k * 100) + '%"></b>'; }
  $('#ohull').innerHTML = h + '</span>';
  $('#ograde').innerHTML = '<b class="og-' + g.k + '">' + g.name + '</b><span>' + (s.phase === 'run' ? 'if the pods went now' : 'the pods go in') + '</span>';
  D.ORBIT_ORDER.forEach(function (id) {
    var b = $('#oab-' + id), A = D.ORBIT_ABIL[id], cd = s.cd[id] || 0;
    if (!b) return;
    b.className = 'supb cat-orbital' + (cd > 0 || s.phase !== 'run' ? ' wait' : ' ready') + (S.oui.arm === id ? ' on' : '');
    b.children[2].textContent = s.phase !== 'run' ? '' : cd > 0 ? Math.ceil(cd) + ' s' : A.aim ? 'Tap to aim' : 'Ready';
    b.children[3].style.height = (cd > 0 && s.phase === 'run' ? Math.min(100, 100 * cd / A.cd) : 0) + '%';
  });
  $('#opause').textContent = S.paused ? 'Resume' : 'Pause'; $('#opause').className = S.paused ? 'on' : '';
  $('#ospeed').textContent = S.speed + 'x';
  $('#oauto').textContent = 'Autopilot: ' + (s.auto && s.phase === 'run' ? 'on' : 'off'); $('#oauto').className = s.auto && s.phase === 'run' ? 'on' : '';
  $('#oskip').className = 'ghost' + (s.phase === 'run' ? '' : ' off');
  $('#oaim').hidden = !S.oui.arm;
  if (S.oui.arm) $('#oaimtxt').textContent = D.ORBIT_ABIL[S.oui.arm].name + ': tap where';
  /* the banner: lane fire about to hit the carrier, or something latched on */
  band = s.phase === 'run' ? s.bands.filter(function (q) { return !q.fired && Math.abs(c.y - q.y) < q.h + 14; })[0] : null;
  lat = s.phase === 'run' && s.units.some(function (u) { return u.alive && u.latched >= 0; });
  el = $('#obanner');
  if (band) { el.textContent = 'Lane fire in ' + Math.max(0, band.warn).toFixed(1) + ' s: steer out of the red'; el.className = 'banner on alarm'; }
  else if (lat) { el.textContent = 'Boarded: aim flak at the carrier, or press 1 twice'; el.className = 'banner on alarm'; }
  else el.className = 'banner';
  songUi();
}
function okey(e) {
  var s = S.o, k = e.key.toLowerCase();
  if (s.phase !== 'run') { if (k === 'enter') { e.preventDefault(); ACT.odrop(); } return; }
  if (k === 'w' || k === 'arrowup') { e.preventDefault(); oSteer(s.car.ty - 70); }
  else if (k === 's' || k === 'arrowdown') { e.preventDefault(); oSteer(s.car.ty + 70); }
  else if (k.length === 1 && k >= '1' && k <= String(D.ORBIT_ORDER.length)) oAbility(D.ORBIT_ORDER[+k - 1]);
  else if (k === ' ') { e.preventDefault(); ACT.pause(); }
  else if (k === 'f') ACT.speed();
  else if (k === 'a') ACT.oauto();
  else if (k === 'escape') { S.oui.arm = null; ohud(); }
}

/* the weather chip: today's weather, or the clear sky a Weather Machine is holding */
function wxChip(b) {
  var wx = D.WEATHER[b.weather], el = $('#wxchip');
  S.wxK = b.weather;
  if (!el) return;
  el.className = 'wxchip wx-' + b.weather;
  el.innerHTML = '<i class="dot"></i><b>' + wx.name + (b.wxMachine ? ' (Weather Machine)' : '') + '</b>' + (b.wind ? '<span class="wind" style="transform:rotate(' + b.wind.a + 'rad)">&#10140;</span>' : '');
  el.title = D.ENVS[b.env].name + '. ' + D.ENVS[b.env].text + ' ' + wx.name + '. ' + wx.text + (b.wxMachine ? ' A Weather Machine holds the sky clear while it stands; ' + D.WEATHER[b.wx0].name + ' comes back when it falls.' : '');
}

function mountBattle() {
  var b = S.b, cv = $('#field');
  R.attach(cv); R.begin(b);
  $('#zname').textContent = S.zone.name;
  wxChip(b);
  var h = '';
  b.supports.forEach(function (id, i) {
    var s = D.SUPPORT[id];
    h += '<button data-act="sup" data-id="' + id + '" id="sup-' + id + '" class="supb cat-' + s.cat + '" title="' + esc(s.text) + ' Right click, or Shift and ' + D.supKey(i) + ': make it a priority call-in."><span class="key">' + D.supKey(i) + '</span><b>' + s.name + '</b><small></small><i class="cool"></i><em class="pri"></em></button>';
  });
  $('#sups').innerHTML = h || '<span class="dim">No call-ins loaded.</span>';
  $('#sups').className = 'sups' + (b.supports.length > 6 ? ' many' : '');      /* up to ten: smaller buttons, names on one line */
  S.sqSig = '';
  /* the bars under the map can grow or shrink, and the map must follow or clicks land in the wrong place */
  if (S.ro) S.ro.disconnect();
  if (root.ResizeObserver) { S.ro = new root.ResizeObserver(function () { if (S.screen === 'battle' && cv.isConnected) R.layout(); }); S.ro.observe(cv); }
  cv.addEventListener('dblclick', function () { if (S.b && S.b.phase === 'deploy' && S.ui.lz && !liveSel().length) dropNow(); });
  cv.addEventListener('pointercancel', function () { ptr.down = false; ptr.drag = false; ptr.grab = null; S.ui.ghost = null; S.ui.box = null; });
  cv.addEventListener('pointerdown', pDown); cv.addEventListener('pointermove', pMove); cv.addEventListener('pointerup', pUp);
  cv.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && S.b && S.b.phase !== 'deploy' && !S.ui.sid) S.ui.mx = undefined; });
  cv.addEventListener('wheel', function (e) { if (S.b && S.b.phase === 'deploy' && S.ui.lz && !S.b.lzs.length) { e.preventDefault(); S.b.face += (e.deltaY > 0 ? 1 : -1) * Math.PI / 24; S.ui.faceManual = true; return; } if (S.ui.sid && D.SUPPORT[S.ui.sid].line) { e.preventDefault(); S.ui.ang = (S.ui.ang || 0) + (e.deltaY > 0 ? 1 : -1) * Math.PI / 12; S.ui.angManual = true; } }, { passive: false });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); backOut(); });
  hud(true);
}

var ptr = { down: false, x: 0, y: 0, drag: false };
function evPos(e) { var r = e.target.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
/* ------------------------------------------------------------------ choosing troopers, posts and orders */
function onDrop(b) { var l = b.squad.slice(); b.wings.forEach(function (w) { l = l.concat(w); }); return l.concat(b.reserves); }
function roster(b) {
  var out = b.deployed.map(function (u) { return u.tr.id; });
  onDrop(b).forEach(function (t) { if (out.indexOf(t.id) < 0) out.push(t.id); });
  return out;
}
function trooperOf(b, id) {
  var u = Sim.unitOf(b, id);
  if (u) return u.tr;
  return onDrop(b).filter(function (t) { return t.id === id; })[0] || null;
}
function canPick(b, id) { var u = Sim.unitOf(b, id); return u ? u.alive && !u.downed : !!trooperOf(b, id); }
function liveSel() {
  var b = S.b;
  if (!b || !S.ui) return [];
  S.ui.sel = (S.ui.sel || []).filter(function (id) { return canPick(b, id); });
  if (!S.ui.sel.length) S.ui.arm = null;
  return S.ui.sel;
}
/* 'push', 'hold' or 'mixed': what the living squad is doing as a whole */
function squadOrder(b) {
  var seen = {}, n = 0;
  b.deployed.forEach(function (u) { if (u.alive && !u.downed) { seen[u.order] = 1; n++; } });
  var k = Object.keys(seen);
  return !n ? (b.stance === 'hold' ? 'hold' : 'push') : k.length === 1 && (k[0] === 'push' || k[0] === 'hold') ? k[0] : 'mixed';
}
function pickTrooper(id, add) {
  var b = S.b, sel = liveSel(), why = '';
  if (!b || (b.phase !== 'deploy' && b.phase !== 'fight')) return;
  if (S.ui.arm === 'escort' && sel.length) {
    if (sel.length === 1 && sel[0] === id) { toast('Choose another trooper to escort.'); return; }
    sel.forEach(function (s) { if (s !== id) why = Sim.order(b, s, 'escort', id) || why; });
    S.ui.arm = null;
    if (why) toast(why + '.');
    hud(true); return;
  }
  if (!canPick(b, id)) return;
  var i = sel.indexOf(id);
  if (add) { if (i >= 0) sel.splice(i, 1); else sel.push(id); }
  else S.ui.sel = i >= 0 && sel.length === 1 ? [] : [id];
  S.ui.sid = null;
  hud(true);
}
function landPoint() { var b = S.b, z = S.ui.lz; return z ? { x: z.x + (b.wind ? b.wind.x : 0), y: z.y + (b.wind ? b.wind.y : 0) } : null; }
function pinLZ(x, y) {
  var b = S.b;
  S.ui.lz = { x: Math.max(60, Math.min(fW() - 60, x)), y: Math.max(60, Math.min(fH() - 60, y)) };
  S.ui.mx = S.ui.lz.x; S.ui.my = S.ui.lz.y;
  var l = landPoint();
  if (!S.ui.faceManual && !b.lzs.length) b.face = Sim.autoFace(b, l.x, l.y);      /* the formation faces from the first pod only */
  hud(true);
}
function dropNow(quiet) {
  var b = S.b, z = S.ui.lz, G = S.G;
  if (!b || b.phase !== 'deploy') return;
  if (!z) { toast('Set the landing zone on the map first.'); return; }
  if (!b.lzs.length) {
    /* remember the posts and orders, so the next drop can start from them */
    var keep = {}, now = Sim.savePlan(b);
    G.roster.forEach(function (t) { if (now[t.id]) keep[t.id] = now[t.id]; else if (G.form && G.form[t.id]) keep[t.id] = G.form[t.id]; });
    G.form = keep;
    saveGame();
  }
  Sim.deploy(b, z.x, z.y);
  if (b.phase === 'deploy') {      /* another pod to place: start it at a suggested spot */
    var nx = Sim.suggestLZ(b); S.ui.sel = []; S.ui.arm = null; pinLZ(nx.x, nx.y);
    if (!quiet) toast('Pod ' + (b.lzs.length + 1) + ' of ' + (b.wings.length + 1) + ': move its landing zone or drop it where it is.');
    return;
  }
  sound('jet');
  S.ui.mx = undefined; S.ui.lz = null; S.ui.sel = []; S.ui.arm = null;
  hud(true);
}
/* the trooper, or before the drop the post marker, under a point on the map */
function trooperAt(w) {
  var b = S.b, best = null, bd = Math.max(15, 21 / R.cam.s), l = landPoint();
  if (b.phase === 'deploy') {
    if (l && !b.lzs.length) b.squad.forEach(function (t) { var q = Sim.planPost(b, t.id, l.x, l.y), d = Math.hypot(q.x - w.x, q.y - w.y); if (d < bd) { bd = d; best = t.id; } });
  } else b.deployed.forEach(function (u) { var d = Math.hypot(u.x - w.x, u.y - w.y); if (u.alive && !u.downed && d < bd) { bd = d; best = u.tr.id; } });
  return best;
}
function basePos(id) {
  var b = S.b, l = landPoint(), u = Sim.unitOf(b, id);
  return b.phase === 'deploy' ? (l ? Sim.planPost(b, id, l.x, l.y) : null) : u ? { x: u.x, y: u.y } : null;
}
function placeAt(id, x, y) {
  var b = S.b, l = landPoint();
  return b.phase === 'deploy' ? Sim.placeFromPod(b, id, x - l.x, y - l.y) : Sim.place(b, id, x, y);
}
/* several troopers sent to one point stand in a row across the way they are going */
function sendSel(x, y) {
  var b = S.b, sel = liveSel(), n = sel.length, l = landPoint(), why = '', ok = 0;
  var ox = l ? l.x : b.cx, oy = l ? l.y : b.cy, a = Math.atan2(y - oy, x - ox);
  sel.forEach(function (id, k) {
    var off = (k - (n - 1) / 2) * 38, e = placeAt(id, x - Math.sin(a) * off, y + Math.cos(a) * off);
    if (e) why = e; else ok++;
  });
  if (why && !ok) toast(why + '.');
  hud(true);
}
/* Esc and the right button undo one step at a time */
function backOut() {
  var b = S.b;
  if (b && b.phase === 'deploy' && b.lzs.length && !(S.ui.sel || []).length) { Sim.resetLZ(b); S.ui.lz = null; S.ui.mx = undefined; toast('Back to the first pod. Set its landing zone again.'); hud(true); return; }
  if (S.ui.sid) S.ui.sid = null;
  else if (S.ui.arm) S.ui.arm = null;
  else S.ui.sel = [];
  S.ui.ghost = null; S.ui.box = null; ptr.grab = null;
  hud(true);
}

function pDown(e) {
  var p = evPos(e), b = S.b;
  ptr.down = true; ptr.x = p.x; ptr.y = p.y; ptr.drag = false; S.touch = e.pointerType !== 'mouse'; ptr.grab = null;
  if (!b || e.button === 2 || S.ui.sid || (b.phase !== 'deploy' && b.phase !== 'fight')) return;
  var w = R.toWorld(p.x, p.y);
  ptr.grab = trooperAt(w); ptr.wx = w.x; ptr.wy = w.y; ptr.sx = p.x; ptr.sy = p.y;
  try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
}
function pMove(e) {
  var p = evPos(e), b = S.b;
  if (!b) return;
  if (ptr.down && ptr.grab !== null && ptr.grab !== undefined && S.ui.arm !== 'escort') {
    if (!S.ui.ghost && Math.abs(p.x - ptr.sx) + Math.abs(p.y - ptr.sy) < 8) return;
    var w = R.toWorld(p.x, p.y), sel = liveSel();
    S.ui.ghost = { ids: sel.indexOf(ptr.grab) >= 0 ? sel.slice() : [ptr.grab], dx: w.x - ptr.wx, dy: w.y - ptr.wy };
    return;
  }
  if (ptr.down && !S.touch && !S.ui.sid && !R.canPan() && b.phase === 'fight' && ptr.sx !== undefined && e.buttons === 1) {
    if (S.ui.box || Math.abs(p.x - ptr.sx) + Math.abs(p.y - ptr.sy) > 10) { var bw = R.toWorld(p.x, p.y); S.ui.box = { x1: ptr.wx, y1: ptr.wy, x2: bw.x, y2: bw.y }; }
    return;
  }
  if (ptr.down && R.canPan() && (ptr.drag || Math.abs(p.x - ptr.x) + Math.abs(p.y - ptr.y) > 9)) {
    R.pan(p.x - ptr.x, p.y - ptr.y); ptr.x = p.x; ptr.y = p.y; ptr.drag = true; return;
  }
  if (e.pointerType === 'mouse' && !(b.phase === 'deploy' && S.ui.lz)) aimAt(p);
}
function aimAt(p) {
  var w = R.toWorld(p.x, p.y), b = S.b;
  S.ui.mx = Math.max(0, Math.min(fW(), w.x)); S.ui.my = Math.max(0, Math.min(fH(), w.y));
  if (S.ui.sid && D.SUPPORT[S.ui.sid].line && !S.ui.angManual) S.ui.ang = Math.atan2(S.ui.my - b.cy, S.ui.mx - b.cx) + Math.PI / 2;
}
function pUp(e) {
  var p = evPos(e), b = S.b, was = ptr.drag, grab = ptr.grab, ghost = S.ui.ghost, box = S.ui.box, why = '', w;
  ptr.down = false; ptr.drag = false; ptr.grab = null; S.ui.ghost = null; S.ui.box = null;
  if (!b || was) return;
  if (ghost) {                                /* a trooper or a post marker was dragged */
    ghost.ids.forEach(function (id) { var q = basePos(id), e2 = q ? placeAt(id, q.x + ghost.dx, q.y + ghost.dy) : ''; if (e2) why = e2; });
    if (why) toast(why + '.');
    hud(true); return;
  }
  if (box) {                                  /* a box was dragged over the ground */
    var x1 = Math.min(box.x1, box.x2), x2 = Math.max(box.x1, box.x2), y1 = Math.min(box.y1, box.y2), y2 = Math.max(box.y1, box.y2);
    S.ui.sel = b.deployed.filter(function (u) { return u.alive && !u.downed && u.x >= x1 && u.x <= x2 && u.y >= y1 && u.y <= y2; }).map(function (u) { return u.tr.id; });
    hud(true); return;
  }
  if (e.button === 2) return;
  if (S.ui.sid) {
    aimAt(p);
    if (S.touch) { hud(true); return; }       /* on touch a tap only aims, the Fire button commits */
    commit(S.ui.mx, S.ui.my); return;
  }
  if (b.phase !== 'deploy' && b.phase !== 'fight') return;
  w = R.toWorld(p.x, p.y);
  if (grab !== null && grab !== undefined) { pickTrooper(grab, S.touch || e.shiftKey || e.ctrlKey); return; }
  if (S.ui.arm === 'escort') { toast('Pick the trooper to escort.'); return; }
  if (liveSel().length) { sendSel(Math.max(0, Math.min(fW(), w.x)), Math.max(0, Math.min(fH(), w.y))); return; }
  if (b.phase === 'deploy') pinLZ(w.x, w.y);
}
function commit(x, y) {
  var b = S.b;
  if (!b) return;
  if (!S.ui.sid) return;
  var why = Sim.call(b, S.ui.sid, x, y, S.ui.ang || 0);
  if (why) { toast(why); return; }
  S.ui.sid = null; if (S.touch) S.ui.mx = undefined;
  hud(true);
}
/* a priority call-in: the ship calls it the moment it is ready, before anything else, and keeps command points for it */
function togglePrio(id) {
  var b = S.b;
  if (!b || b.supports.indexOf(id) < 0) return;
  var at = Sim.setPrio(b, id), nm = D.SUPPORT[id].name;
  if (S.G) S.G.prio = b.prio.slice();          /* remembered for the next drop */
  toast(at ? nm + ' is P' + at + '. The ship calls it the moment it is ready' + (at === 2 ? ', after P1' : at > 2 ? ', after P1 to P' + (at - 1) : '') + ', and keeps command points for it.' : nm + ' is no longer a priority.');
  hud(true);
}
function pickSupport(id) {
  var b = S.b;
  if (!b || b.supports.indexOf(id) < 0) return;
  if (S.ui.sid === id) { S.ui.sid = null; hud(true); return; }
  var why = Sim.canCall(b, id);
  if (why) { toast(D.SUPPORT[id].name + ': ' + why.toLowerCase() + '.'); return; }
  S.ui.sid = id; S.ui.angManual = false; S.ui.arm = null;
  if (S.touch && R.canPan()) { var vc = R.viewCenter(); S.ui.mx = Math.max(0, Math.min(fW(), vc.x)); S.ui.my = Math.max(0, Math.min(fH(), vc.y)); }
  else if (S.ui.mx === undefined) { S.ui.mx = b.goal ? b.goal.x : b.cx; S.ui.my = b.goal ? b.goal.y : b.cy; }
  S.ui.ang = Math.atan2(S.ui.my - b.cy, S.ui.mx - b.cx) + Math.PI / 2;
  hud(true);
}

function objective(b) {
  if (b.phase === 'deploy') return 'Choose where the pod lands' + (b.orbit ? '. ' + b.orbit.name + (b.orbit.scatter ? ': the pods drift up to ' + b.orbit.scatter + ' m off the mark' : ': the pods land on the mark') : '');
  if (b.type === 'endless') {
    var wv = b.waveLive ? 'Wave ' + b.wave + ', ' + b.enemies + ' hostile' + (b.enemies === 1 ? '' : 's') : (b.wave ? 'Wave ' + b.wave + ' beaten. Next in ' : 'First wave in ') + Math.max(0, Math.ceil(b.breakT)) + ' s';
    return wv + (b.spec.rqMul ? '. ' + b.waveRq + ' RQ banked' : '') + (b.survived >= T.endlessMin ? '. Extract when ready' : '. Extraction opens after wave ' + T.endlessMin);
  }
  if (b.grown) return 'New ground' + (D.GROW.length > 1 ? ' ' + b.grown + ' of ' + D.GROW.length : '') + ': ' + count(b.enemies, 'hostile') + ' left. The win is already yours';
  if (b.type === 'hold') return 'Hold: ' + Math.max(0, Math.ceil(T.holdTime - b.holdT)) + ' s to go, ' + b.enemies + ' hostiles on the field';
  if (b.type === 'demolish') return b.keysLeft + ' marked structure' + (b.keysLeft === 1 ? '' : 's') + ' left, ' + b.enemies + ' hostiles';
  if (b.type === 'boss' && b.bossDown) return (b.clearing ? 'Target down. Clearing the field: ' : 'Target down, ') + b.enemies + ' hostile' + (b.enemies === 1 ? '' : 's') + ' left';
  if (b.type === 'boss') return 'Kill the marked target, ' + b.enemies + ' hostiles';
  return b.enemies + ' hostile' + (b.enemies === 1 ? '' : 's') + ' left';
}

/* everyone was told to stay and everything left is asleep: nothing will happen until someone pushes */
function stalled(b) {
  if (b.phase !== 'fight' || !b.landed || b.type === 'hold' || !b.alive0 || b.pushN || b.extractT >= 0) return false;
  for (var i = 0; i < b.units.length; i++) { var u = b.units[i]; if (u.alive && u.side === 1 && !u.idle && u.kind !== 'struct') return false; }
  return b.enemies > 0;
}

/* M or the order bar: a medipack from the first selected trooper who has one; with nobody selected, from the most hurt carrier */
function medNow() {
  var b = S.b;
  if (!b || b.phase !== 'fight') return;
  var sel = liveSel(), pick = null, why = '';
  sel.forEach(function (id) { var u = Sim.unitOf(b, id), w = Sim.medWhy(b, u); if (!pick && !w) pick = u; else if (!why) why = w; });
  if (!pick && !sel.length) b.deployed.forEach(function (u) { if (!Sim.medWhy(b, u) && (!pick || u.hp / u.max < pick.hp / pick.max)) pick = u; });
  if (!pick || !Sim.useMed(b, pick)) toast((why || (b.deployed.some(function (u) { return u.alive && u.meds > 0; }) ? 'Nobody close to a medipack is hurt' : 'No medipack to use')) + '.');
  hud(true);
}
function hud(force) {
  var b = S.b;
  if (!b || S.screen !== 'battle' || !$('#squad')) return;
  var i, u, h = '';
  $('#objtxt').textContent = objective(b);
  if (S.wxK !== b.weather) wxChip(b);
  songUi();
  /* boss bar */
  var boss = null;
  for (i = 0; i < b.units.length; i++) if (b.units[i].alive && b.units[i].boss) boss = b.units[i];
  var bb = $('#bossbar');
  if (boss) { bb.hidden = false; bb.firstChild.style.width = Math.max(0, 100 * boss.hp / boss.max) + '%'; bb.lastChild.textContent = boss.name + (boss.shield > 0 ? ' (shielded)' : ''); } else bb.hidden = true;
  /* squad */
  var list = b.deployed.length ? b.deployed : [];
  var sel = liveSel();
  function tag(id) {
    var k = Sim.orderOf(b, id), o = D.ORDERS[k], w = k === 'escort' ? trooperOf(b, Sim.wardOf(b, id)) : null;
    var qu = Sim.unitOf(b, id);
    if (qu && qu.alive && qu.shakeT > 0) return '<em class="otag" style="color:#c8a8ff">Shaken</em>';
    if (qu && qu.alive && qu.furyT > 0) return '<em class="otag" style="color:#ff8a5a">Fury</em>';
    return '<em class="otag" style="color:' + (k === 'push' ? 'var(--dim)' : o.color) + '">' + o.name + (w ? ' ' + esc(w.name.split(' ').pop()) : '') + '</em>';
  }
  function row(id, cls, title, inner) { return '<div class="sq' + cls + (sel.indexOf(id) >= 0 ? ' sel' : '') + '" data-act="sqsel" data-id="' + id + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + inner + '</div>'; }
  if (!list.length) [b.squad].concat(b.wings).forEach(function (w, k) { w.forEach(function (t) { h += row(t.id, ' wait', '', chip(t.cls) + '<div><b>' + esc(t.name) + '</b><small>' + (b.wings.length ? 'in pod ' + (k + 1) : 'in the pod') + '</small>' + tag(t.id) + '</div>'); }); });
  list.forEach(function (q) {
    var dots = '';
    if (q.aug) for (var ak in q.aug) dots += '<i class="adot" style="background:' + q.aug[ak].color + '" title="' + esc(q.aug[ak].name) + '"></i>';
    h += row(q.tr.id, q.downed ? ' down' : '', (D.PERS[q.tr.pers] ? D.PERS[q.tr.pers].name : '') + (q.tr.feats && q.tr.feats.length ? '. ' + q.tr.feats.map(function (f) { return D.FEATS[f].name; }).join(', ') : '') + (q.aug ? '. ' + Object.keys(q.aug).map(function (k2) { return q.aug[k2].name; }).join(', ') : ''), chip(q.cls) + '<div><b>' + (q.officer ? '<i class="star">&#9733;</i>' : '') + esc(q.name) + dots + (q.flvl ? '<i class="flvl" title="Field levels this drop">+' + q.flvl + '</i>' : '') + (q.meds > 0 && !q.downed ? '<i class="medb" data-act="usemed" data-id="' + q.tr.id + '" title="' + count(q.meds, 'medipack') + '. Press to use one now (M)">+' + q.meds + '</i>' : '') + '</b>' +
      (q.downed ? (q.evac ? '<small class="ok">taken aboard</small>' : '<small class="bad">down</small>') : '<span class="hpb"><i></i></span><span class="abb"><i></i></span>' + tag(q.tr.id)) + '</div>');
  });
  b.reserves.forEach(function (t) { h += row(t.id, ' wait', '', chip(t.cls) + '<div><b>' + esc(t.name) + '</b><small>in reserve</small>' + tag(t.id) + '</div>'); });
  /* rebuilt only when something other than a bar changed, so a click lands and the list keeps its place */
  if (h !== S.sqSig || !$('#squad').firstChild) { $('#squad').innerHTML = h; S.sqSig = h; }
  list.forEach(function (q, qi) {
    var el = $('#squad').children[qi], f = Math.max(0, q.hp / q.max), bar = el && el.querySelector('.hpb i'), ab = el && el.querySelector('.abb i');
    if (bar) { bar.style.width = (f * 100) + '%'; bar.className = f > 0.5 ? '' : f > 0.25 ? 'mid' : 'low'; }
    if (ab) ab.style.width = Math.max(0, Math.min(100, 100 * (1 - q.ab / q.abMax))) + '%';
  });
  /* the order bar */
  var ob = $('#orders'), showOrd = sel.length > 0 && (b.phase === 'deploy' || b.phase === 'fight') && b.extractT < 0;
  ob.hidden = !showOrd;
  if (showOrd) {
    var t0 = trooperOf(b, sel[0]), k0 = Sim.orderOf(b, sel[0]), same = sel.every(function (id) { return Sim.orderOf(b, id) === k0; });
    var wd = sel.length === 1 && k0 === 'escort' ? trooperOf(b, Sim.wardOf(b, sel[0])) : null;
    $('#olabel').innerHTML = sel.length === 1 ? '<b>' + esc(Game.rankOf(t0) + ' ' + t0.name) + '</b> ' + D.CLASSES[t0.cls].name + (wd ? ', escorting ' + esc(wd.name) : '') : '<b>' + sel.length + ' troopers</b>' + (same ? '' : ' with different orders');
    var mcar = 0;
    sel.forEach(function (id) { var mu = Sim.unitOf(b, id); if (mu && mu.alive) mcar += mu.meds || 0; });
    $('#bmed').hidden = !mcar || b.phase !== 'fight'; $('#bmed').innerHTML = 'Medipack ' + mcar + '<small>M</small>';
    D.ORDER_LIST.forEach(function (k) { $('#ord-' + k).className = S.ui.arm === 'escort' ? (k === 'escort' ? 'on' : '') : same && k === k0 ? 'on' : ''; });
  }
  /* command points */
  var cp = '<b>' + Math.floor(b.cp) + '</b><span>CP</span><div class="pips">';
  for (i = 0; i < b.cpMax; i++) { var fill = Math.max(0, Math.min(1, b.cp - i)); cp += '<i><em style="height:' + (fill * 100) + '%"></em></i>'; }
  $('#cp').innerHTML = cp + '</div>';
  b.supports.forEach(function (id) {
    var el = $('#sup-' + id), s = D.SUPPORT[id];
    if (!el) return;
    var why = Sim.canCall(b, id), cd = b.cd[id] || 0;
    var pr = b.prio.indexOf(id) + 1;
    el.className = 'supb cat-' + s.cat + (why ? ' off' : ' ready') + (S.ui.sid === id ? ' on' : '') + (pr ? ' prio' : '');
    if (el.children[4]) el.children[4].textContent = pr ? 'P' + pr : '';
    el.children[2].textContent = cd > 0 ? Math.ceil(cd) + ' s' : (why && why !== 'Wait for the pod' && why.indexOf('Need') < 0 ? why : Sim.cpCost(b, id) + ' CP' + (id === 'reinforce' ? ', ' + b.reserves.length + ' left' : ''));
    el.children[3].style.height = (cd > 0 ? Math.min(100, 100 * cd / s.cd) : 0) + '%';
  });
  /* buttons */
  $('#bpause').textContent = S.paused ? 'Resume' : 'Pause'; $('#bpause').className = S.paused ? 'on' : '';
  $('#bspeed').textContent = S.speed + 'x';
  var so = squadOrder(b);
  $('#bstance').textContent = so === 'hold' ? 'All holding' : so === 'push' ? 'All pushing' : 'Mixed orders'; $('#bstance').className = so === 'push' ? '' : 'on';
  $('#bauto').textContent = 'Fire control: ' + (S.auto ? 'ship' : 'yours'); $('#bauto').className = S.auto ? 'on' : '';
  $('#bextract').textContent = b.extractT >= 0 ? 'Teleport in ' + Math.ceil(b.extractT) + ' s' : b.type === 'endless' && b.survived < T.endlessMin ? 'Extract after wave ' + T.endlessMin : (Date.now() < S.extractArm ? 'Confirm extract' : 'Extract');
  /* banner and aim bar */
  var ban = $('#banner'), aim = $('#aim'), txt = '';
  var tap = S.touch ? 'Tap' : 'Click';
  if (S.ui.arm === 'escort') txt = 'Escort: ' + tap.toLowerCase() + ' the trooper to stay beside, on the map or in the list.';
  else if (b.phase === 'deploy' && b.lzs.length) txt = 'Pod ' + (b.lzs.length + 1) + ' of ' + (b.wings.length + 1) + ': ' + b.wings[b.lzs.length - 1].map(function (t) { return t.name.split(' ').pop(); }).join(', ') + '. ' + tap + ' the ground to move its landing zone, then Drop here. Esc goes back to the first pod.';
  else if (b.phase === 'deploy' && !S.ui.lz) txt = tap + ' to set the landing zone' + (b.wings.length ? ' of the first pod, the one with the formation' : '') + '. ' + (b.type === 'endless' ? 'Waves come in from the edges, so the middle gives the most room.' : 'The pod hits like a bomb. Red rings are camps; step inside the faint ring and they wake.') + (b.wind ? ' Gale: the pod lands at the end of the dashed line.' : '');
  else if (b.phase === 'deploy') txt = sel.length ? tap + ' the ground to set the post, or choose an order below.' : 'Drag a marker to place that trooper, or pick a formation. ' + tap + ' the ground to move the landing zone. Then Drop here' + (S.touch ? '.' : ' (Enter or double click).');
  else if (b.wipeT >= 0) txt = 'SQUAD DOWN. Drop a reinforcement pod in the next ' + Math.ceil(b.wipeT) + ' seconds or the zone is lost.';
  else if (S.paused) txt = 'Paused. You can still aim, call strikes, place troopers and give orders.';
  else if (!S.ui.sid && sel.length && b.phase === 'fight') txt = tap + ' the ground to send ' + (sel.length > 1 ? 'them' : 'this trooper') + ' there. Drag works too.';
  else if (stalled(b)) txt = 'Nothing is awake and nobody is on Push. Give a Push order to go on.';
  else if (S.ui.sid) txt = D.SUPPORT[S.ui.sid].name + ': ' + (S.touch ? 'tap the target, then Fire.' : 'click the target. Right click or Esc cancels.') + (D.SUPPORT[S.ui.sid].line ? ' R or the wheel turns the run.' : '');
  ban.textContent = txt; ban.className = 'banner' + (txt ? ' on' : '') + (b.wipeT >= 0 ? ' alarm' : '');
  var showAim = b.phase === 'deploy' || !!S.ui.sid;
  aim.hidden = !showAim; $('#sups').style.display = b.phase === 'deploy' || (showAim && S.touch) ? 'none' : '';      /* nothing can be called before the pod is down */
  if (showAim) {
    $('#aimtxt').textContent = b.phase === 'deploy' ? 'Landing zone' : D.SUPPORT[S.ui.sid].name;
    $('#bfire').textContent = b.phase === 'deploy' ? 'Drop here' : 'Fire';
    /* before the landing the bar always shows the same buttons, so the map above it never jumps */
    $('#bfire').style.display = b.phase === 'deploy' || (S.touch && S.ui.mx !== undefined) ? '' : 'none';
    $('#bfire').style.opacity = b.phase === 'deploy' && !S.ui.lz ? 0.45 : '';
    $('#brot').style.display = b.phase === 'deploy' || (S.ui.sid && D.SUPPORT[S.ui.sid].line) ? '' : 'none';
    $('#forms').hidden = b.phase !== 'deploy';
    var fl = S.G.form; $('#bformlast').style.display = fl && b.squad.some(function (t) { return fl[t.id]; }) ? '' : 'none';
    var sg = aim.querySelector('[data-act="suggest"]');
    if (b.phase === 'deploy' && !sg) { var nb = document.createElement('button'); nb.dataset.act = 'suggest'; nb.className = 'ghost'; nb.textContent = 'Suggest one'; aim.insertBefore(nb, aim.children[1]); }
    else if (b.phase !== 'deploy' && sg) sg.remove();
    var adb = aim.querySelector('[data-act="autodropnow"]');
    if (b.phase === 'deploy' && !adb) { var ab = document.createElement('button'); ab.dataset.act = 'autodropnow'; ab.className = 'ghost'; ab.textContent = 'Auto drop'; ab.title = 'Drop every pod on a suggested landing zone now. Auto drop on the title screen or the briefing does this on every drop.'; aim.insertBefore(ab, aim.children[2] || null); }
    else if (b.phase !== 'deploy' && adb) adb.remove();
    aim.querySelector('[data-act="cancel"]').style.display = b.phase === 'deploy' ? 'none' : '';
  }
  /* the boss is down with hostiles left: take the win, or clear the field; or the zone is won and new ground opens beyond it */
  var bc = $('#bosscard'), ask = b.ask === 'boss' || b.ask === 'grow' ? b.ask : '';
  if (ask && bc.dataset.ask !== ask) {
    bc.hidden = false; bc.dataset.ask = ask;
    bc.innerHTML = ask === 'grow' ? growCard(b) : '<div class="vic">Target down</div><h1>' + esc((b.bossName || 'The boss').toUpperCase()) + ' IS DEAD</h1><p>The zone is won. ' + count(b.enemies, 'hostile') + ' still on the field.</p>' +
      '<div class="bcrow"><button data-act="bosswin" class="big">Take the win now</button><button data-act="bossclear" class="big hot">Clear the field</button></div>' +
      '<div class="bcrow"><button data-act="autopushnow" class="ghost" title="Clear the field now, and from now on push on at every cleared zone without asking (Auto push).">Always push</button></div>' +
      '<p class="bcnote">Clearing the field pays ' + Math.round(T.clearPay * 100) + '% more requisition once the last hostile falls, and every kill is more experience. The win stands whatever happens: Extract, a wipe or the clock only end the drop early. Anyone downed can still die.</p>';
    fanfare(false);
  } else if (!ask && !bc.hidden) { bc.hidden = true; bc.dataset.ask = ''; }
  /* end card */
  var ec = $('#endcard');
  if (S.ended && S.endT <= 0 && ec.hidden) {
    var won = b.result === 'won', mv = won ? Sim.mvp(b) : null;
    ec.hidden = false; ec.className = 'endcard res-' + b.result;
    if (won) {
      ec.innerHTML = '<div class="vic">Victory</div><h1>' + (b.type === 'endless' ? (count(b.survived, 'wave') + ' beaten').toUpperCase() : b.groundClear ? 'NEW GROUND TAKEN' : 'ZONE CLEARED') + '</h1><p>' + b.kills + ' hostiles destroyed, ' + (b.lost ? b.lost + ' trooper' + (b.lost === 1 ? '' : 's') + ' down.' : 'and everyone still on their feet.') + '</p>' +
        (mv ? '<p class="mvp"><i class="star">&#9733;</i> Mission honors: <b>' + esc(Game.rankOf(mv.tr) + ' ' + mv.name) + '</b>, ' + count(mv.kills, 'kill') + (mv.healed > 50 ? ', ' + Math.round(mv.healed) + ' healed' : '') + '</p>' : '') +
        '<button data-act="debrief" class="big">Debrief</button>';
      fanfare(false);
    } else ec.innerHTML = '<h1>' + (b.result === 'extracted' ? 'EXTRACTED' : b.type === 'endless' ? 'OVERRUN AT WAVE ' + b.wave : 'SQUAD LOST') + '</h1><p>' + b.kills + ' hostiles destroyed, ' + b.lost + ' trooper' + (b.lost === 1 ? '' : 's') + ' down.</p><button data-act="debrief" class="big">Debrief</button>';
  }
}

/* Auto push: the zone is won, and the drop pushes on without the card. A dead boss with hostiles left means clearing the field;
   new ground follows once it is empty */
function autoPush(b) {
  var grow = b.ask === 'grow', side = grow ? D.GROW[b.grown].side : '';
  Sim.answer(b, true);
  fanfare(false);
  toast(grow ? 'Auto push: into new ground to the ' + side + '. The win is already yours.' : 'Auto push: ' + (b.bossName || 'the boss') + ' is dead, clearing the field. The win is already yours.');
  hud(true);
}

/* the zone is won and the field can open up: take the win, or push into the new ground */
function growCard(b) {
  var st = D.GROW[b.grown], more = b.grown + 1 < D.GROW.length;
  return '<div class="vic">' + (b.grown ? 'New ground taken' : 'Zone cleared') + '</div><h1>THE FIELD OPENS ' + st.side.toUpperCase() + '</h1>' +
    '<p>The zone is won. Scouts report ' + count(st.camps, 'camp') + ' on new ground to the ' + st.side + (b.enemies ? ', and ' + count(b.enemies, 'hostile') + ' still on this field' : '') + '.</p>' +
    '<div class="bcrow"><button data-act="growwin" class="big">Take the win now</button><button data-act="growpush" class="big hot">Push into new ground</button></div>' +
    '<div class="bcrow"><button data-act="autopushnow" class="ghost" title="Push now, and from now on push on at every cleared zone without asking (Auto push).">Always push</button></div>' +
    '<p class="bcnote">The map grows to take it in. Clear every hostile on it for ' + Math.round(T.growPay * 100) + '% more requisition and ' + T.growXp + ' more experience a trooper, with ' + T.growTime + ' more seconds on the clock and ' + T.growCp + ' command points and a supply drop from Fleet. The win stands whatever happens: Extract, a wipe or the clock only end the drop early. Anyone downed can still die.' +
    (more ? ' Clear it and the field can open once more.' : ' This is the last stretch of ground.') + '</p>';
}

/* the d20 a push rolls: the die spins on screen, lands on the roll and says what it set */
var D20 = { el: null, iv: 0, t1: 0 };
function d20Svg() {
  return '<svg viewBox="0 0 100 100" width="88" height="88" aria-hidden="true"><polygon points="50,4 90,27 90,73 50,96 10,73 10,27" fill="#141a22" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
    '<polygon points="50,22 78,68 22,68" fill="#1d2631" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M50,22 L50,4 M50,22 L10,27 M50,22 L90,27 M22,68 L10,27 M22,68 L10,73 M22,68 L50,96 M78,68 L50,96 M78,68 L90,73 M78,68 L90,27" stroke="currentColor" stroke-width="1.5" fill="none" opacity="0.6"/>' +
    '<text x="50" y="60" text-anchor="middle" font-size="21" font-weight="800" fill="currentColor" font-family="system-ui, sans-serif">20</text></svg>';
}
function d20Show(b, n, megas) {
  var el = D20.el, MG = D.MEGA[b.faction], nm = MG ? D.FACTIONS[b.faction].units[MG.key].name : 'elite', k = 0, num, txt, line;
  var still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!el) { el = D20.el = document.createElement('div'); el.id = 'd20'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  clearInterval(D20.iv); clearTimeout(D20.t1);
  el.style.setProperty('--mc', b.fac.accent);
  el.innerHTML = '<div class="d20die">' + d20Svg() + '</div><div class="d20txt">Rolling the d20 for the new ground</div>';
  num = el.querySelector('text'); line = el.querySelector('.d20txt');
  txt = megas > 1 ? 'Natural 20: two Megas. A ' + nm + ' in each of the two far camps will mega evolve when its camp wakes.' :
    megas ? 'Mega evolution: a ' + nm + ' in the far camp will mega evolve when its camp wakes.' :
    'Quiet ground. ' + T.megaRoll + ' or more sets a Mega, a natural 20 sets two.';
  function land() {
    num.textContent = n; el.className = 'on land' + (megas ? ' mega' : '');
    line.innerHTML = 'D20: <b>' + n + '</b>. ' + esc(txt);
    D20.t1 = setTimeout(function () { el.classList.remove('on'); }, megas ? 4200 : 2600);
  }
  if (still) { land(); return; }
  el.className = 'on spin'; num.textContent = 1 + Math.floor(Math.random() * 20);
  D20.iv = setInterval(function () { if (++k >= 12) { clearInterval(D20.iv); land(); } else num.textContent = 1 + Math.floor(Math.random() * 20); }, 75);
}
/* what the sim set since the last frame: a roll to show, a Mega risen to announce */
function megaWatch(b) {
  if (b.rolls && b.rolls.length > (b._rs || 0)) {
    b._rs = b.rolls.length;
    d20Show(b, b.rolls[b._rs - 1], b.camps.filter(function (c) { return c.mega && c.ground === b.grown; }).length);
  }
  if ((b.megaUp || 0) > (b._mu || 0)) {
    b._mu = b.megaUp;
    var MG = D.MEGA[b.faction];
    toast((MG ? MG.text + ' ' : 'A Mega rises. ') + 'Bring it down for ' + Math.round(T.megaPay * 100) + '% more pay and a power core.', 4200);
  }
}

function tick(dt) {
  var b = S.b;
  if (!b) return;
  if (b.phase === 'fight' && !S.paused && !b.ask) {
    S.acc += dt * S.speed;
    var n = 0;
    while (S.acc >= STEP && n++ < 14) {
      Sim.step(b, STEP); S.acc -= STEP;
      if (S.auto || b.prio.length) { S.autoT -= STEP; if (S.autoT <= 0) { S.autoT = 0.5; Sim.autoSupport(b, undefined, !S.auto); } }
      if (b.phase !== 'fight') break;
    }
    if (n >= 14) S.acc = 0;
  }
  if (b.ask && S.set.autopush && b.phase === 'fight' && !S.paused) autoPush(b);
  megaWatch(b);
  if (!S.ended && b.phase !== 'deploy' && b.phase !== 'fight') { S.ended = true; S.endT = 1.4; S.ui.sid = null; S.ui.sel = []; S.ui.arm = null; }
  if (S.ended && S.endT > 0) S.endT -= dt;
  S.hudT -= dt;
  if (S.hudT <= 0) { S.hudT = 0.12; hud(); }
}

/* a short fanfare for a won zone, a longer one for a freed world or the sector; silent unless sound is on */
function fanfare(big) {
  if (!S.set.sound) return;
  try { fanfareVoices(MIX, audioUp().currentTime + 0.02, big); } catch (e) {}
}
function fanfareVoices(M, t, big) {
  var run = big ? [392, 523, 659, 784] : [523, 659, 784], step = big ? 0.13 : 0.12, i;
  for (i = 0; i < run.length; i++) {
    tone(M, t + i * step, 'square', run[i], run[i], 0.1, 0.05, 0.004, 0.3);
    tone(M, t + i * step, 'sawtooth', run[i], run[i], 0.1, 0.035, 0.004, 0.3);
    tone(M, t + i * step, 'triangle', run[i] / 2, run[i] / 2, 0.1, 0.12, 0.004);
    if (big) tone(M, t + i * step, 'sine', 98, 55, 0.14, 0.55);
  }
  var h = t + run.length * step, hold = big ? 1.6 : 1.0;
  [523, 659, 784, 1047].forEach(function (f) {
    tone(M, h, 'sawtooth', f, f, hold, 0.035, 0.02, 0.5);
    tone(M, h, 'sawtooth', f * 1.004, f * 1.004, hold, 0.025, 0.02, 0.5);
    tone(M, h, 'triangle', f, f, hold, 0.06, 0.02, 0.4);
  });
  tone(M, h, 'sine', 131, 131, hold, 0.45, 0.02);
  tone(M, h, 'sine', 70, 48, 0.5, 0.9);
  hiss(M, h, 'highpass', 6000, 6000, 0.7, big ? 1.4 : 0.8, 0.2, 0.003, 0.5);
}

/* ------------------------------------------------------------------ celebrations: fireworks on any banner on the page */
function celeBanner(kind, title, sub, hues) {
  return '<div class="cele cele-' + kind + '"><canvas class="celec" data-kind="' + kind + '" data-hues="' + hues.join(',') + '"></canvas><div class="celet"><small>' + sub + '</small><h1>' + title + '</h1></div></div>';
}
function celeTick(dt) {
  var cs = app.querySelectorAll('canvas.celec');
  for (var i = 0; i < cs.length; i++) celeDraw(cs[i], dt);
}
function celeDraw(cv, dt) {
  var w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, root.devicePixelRatio || 1), i, j, p;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  var g = cv.getContext('2d'), kind = cv.dataset.kind, hues = (cv.dataset.hues || '40').split(',').map(Number), st = cv._st || (cv._st = { p: [], t: 0, next: 0 });
  st.t += dt; st.next -= dt;
  g.setTransform(d, 0, 0, d, 0, 0);
  var sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#05070c'); sky.addColorStop(1, kind === 'sector' ? '#1d1606' : '#0c1220');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  /* below: a ridge for a zone, the freed planet with a flag on it, or every world of the sector in a row */
  if (kind === 'world') {
    var pr = Math.max(w * 0.55, 160), px = w / 2, py = h + pr * 0.66, pg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.7, pr * 0.1, px, py, pr);
    pg.addColorStop(0, 'hsl(' + hues[0] + ',45%,45%)'); pg.addColorStop(1, 'hsl(' + hues[0] + ',40%,10%)');
    g.fillStyle = pg; g.beginPath(); g.arc(px, py, pr, 0, 6.2832); g.fill();
    g.strokeStyle = 'hsla(' + hues[0] + ',80%,70%,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, pr + 1.5, 0, 6.2832); g.stroke();
    var fx0 = px + w * 0.18, fy0 = py - Math.sqrt(Math.max(0, pr * pr - (w * 0.18) * (w * 0.18))), wv = Math.sin(st.t * 4);
    g.strokeStyle = '#dfe9ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(fx0, fy0 + 2); g.lineTo(fx0, fy0 - 42); g.stroke();
    g.fillStyle = '#ffb347'; g.beginPath(); g.moveTo(fx0, fy0 - 42); g.quadraticCurveTo(fx0 + 14, fy0 - 46 + wv * 3, fx0 + 30, fy0 - 40 + wv * 2);
    g.lineTo(fx0 + 30, fy0 - 27 + wv * 2); g.quadraticCurveTo(fx0 + 14, fy0 - 32 + wv * 3, fx0, fy0 - 28); g.closePath(); g.fill();
  } else if (kind === 'sector') {
    for (i = 0; i < hues.length; i++) {
      var cx = w * (i + 1) / (hues.length + 1), cy = h * 0.8, r2 = Math.min(30, w / (hues.length * 5)), gl = 0.5 + 0.5 * Math.sin(st.t * 2 + i);
      g.fillStyle = 'hsla(' + hues[i] + ',80%,60%,' + (0.12 + 0.15 * gl) + ')'; g.beginPath(); g.arc(cx, cy, r2 * 1.7, 0, 6.2832); g.fill();
      var pg2 = g.createRadialGradient(cx - r2 * 0.4, cy - r2 * 0.4, r2 * 0.1, cx, cy, r2);
      pg2.addColorStop(0, 'hsl(' + hues[i] + ',50%,55%)'); pg2.addColorStop(1, 'hsl(' + hues[i] + ',45%,14%)');
      g.fillStyle = pg2; g.beginPath(); g.arc(cx, cy, r2, 0, 6.2832); g.fill();
    }
  } else {
    g.fillStyle = 'hsl(' + hues[0] + ',30%,12%)'; g.beginPath(); g.moveTo(0, h);
    for (var x = 0; x <= w + 20; x += 20) g.lineTo(x, h - 16 - 8 * Math.sin(x * 0.03) - 5 * Math.sin(x * 0.11));
    g.lineTo(w, h); g.closePath(); g.fill();
  }
  /* rockets up, sparks down */
  if (st.next <= 0 && st.t < 40) {
    st.next = (kind === 'sector' ? 0.16 : kind === 'world' ? 0.3 : 0.5) * (0.6 + Math.random() * 0.8);
    st.p.push({ k: 1, x: w * (0.08 + Math.random() * 0.84), y: h, vx: (Math.random() - 0.5) * 30, vy: -h * (1.1 + Math.random() * 0.5), t: 0, life: 0.5 + Math.random() * 0.3,
      hu: Math.random() < 0.3 ? 45 : hues[Math.floor(Math.random() * hues.length)] });
  }
  for (j = st.p.length - 1; j >= 0; j--) {
    p = st.p[j]; p.t += dt;
    if (p.t >= p.life) {
      if (p.k === 1) for (i = 0; i < 26; i++) { var a = i / 26 * 6.2832, sp = 35 + Math.random() * 70; st.p.push({ k: 2, x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: 0.9 + Math.random() * 0.6, hu: p.hu + (Math.random() - 0.5) * 30 }); }
      st.p.splice(j, 1); continue;
    }
    if (p.k === 2) { p.vy += 70 * dt; p.vx *= 0.985; p.vy *= 0.985; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    var f = p.t / p.life;
    g.globalAlpha = p.k === 1 ? 1 : 1 - f;
    g.fillStyle = p.k === 1 ? '#fff3d0' : 'hsl(' + p.hu + ',95%,' + (70 - 20 * f) + '%)';
    g.beginPath(); g.arc(p.x, p.y, p.k === 1 ? 1.8 : 1.6, 0, 6.2832); g.fill();
  }
  g.globalAlpha = 1;
}
/* ribbons: a stripe in the world's colour for each world freed, gold and red for the sector, the tour number from the second */
function ribbon(tag) {
  var p = String(tag).split('-'), n = +(p[1] || 1), w = D.WORLDS.filter(function (q) { return q.id === p[0]; })[0];
  var title = (w ? w.name + ' Liberation' : 'Sector') + ' ribbon' + (n > 1 ? ', ' + Game.tourName(n).toLowerCase() : '');
  return '<i class="rib' + (w ? '' : ' sec') + '" style="--h:' + (w ? w.hue : 45) + '" title="' + esc(title) + '">' + (n > 1 ? '<s>' + n + '</s>' : '') + '</i>';
}
function ribbons(t) { return t.ribbons && t.ribbons.length ? '<div class="ribbons">' + t.ribbons.map(ribbon).join('') + '</div>' : ''; }
function worldPanel(r) {
  var L = r.liberated;
  return '<section class="celep">' + celeBanner('world', esc(L.name) + ' is free', 'Planet liberated', [L.hue]) +
    '<p>The ' + esc(L.faction) + ' are broken on ' + esc(L.name) + '. ' + count(L.days, 'day') + ', ' + count(L.drops, 'drop') + ', ' + L.wins + ' won, ' + L.kills + ' hostiles destroyed, ' + count(L.kia, 'trooper') + ' lost.</p>' +
    (D.WORLDS[L.wi] ? '<p class="epi">' + esc(D.WORLDS[L.wi].epilogue) + '</p>' : '') +
    '<p class="ribline">' + ribbon(L.tag) + 'Everyone on the roster now wears the ' + esc(L.name) + ' Liberation ribbon.</p></section>';
}
function sectorPanel(r) {
  var X = r.sector, L = r.liberated;
  return '<section class="celep sector">' + celeBanner('sector', 'Sector secured', Game.tourName(X.tour) + ' won', D.WORLDS.map(function (w) { return w.hue; })) +
    '<div class="secstats"><span><b>' + X.days + '</b>days</span><span><b>' + X.drops + '</b>drops</span><span><b>' + X.wins + '</b>won</span><span><b>' + X.kills + '</b>hostiles destroyed</span><span><b>' + X.kia + '</b>lost</span></div>' +
    (L ? '<p>' + esc(L.name) + ' was the last world, and the ' + esc(L.faction) + ' are broken there too. Every world in the sector is free.</p>' + (D.WORLDS[L.wi] ? '<p class="epi">' + esc(D.WORLDS[L.wi].epilogue) + '</p>' : '') : '') +
    '<div class="sechon"><div><b>Top of the company</b>' + X.top.map(function (t) { return '<p>' + chip(t.cls) + ' ' + esc(t.name) + ', ' + count(t.kills, 'kill') + (t.honors ? ', ' + count(t.honors, 'mission honor') : '') + '</p>'; }).join('') + '</div>' +
    '<div><b>Senior officer</b><p>' + esc(X.senior || 'None') + '</p></div>' +
    '<div><b>Roll of honor</b><p>' + (X.fallen.length ? X.fallen.slice(0, 16).map(esc).join(', ') + (X.fallen.length > 16 ? ' and ' + (X.fallen.length - 16) + ' more' : '') + '.' : 'Nobody was lost.') + '</p></div></div>' +
    '<p class="ribline">' + ribbon(X.tag) + 'Everyone on the roster now wears the Sector ribbon' + (X.tour > 1 ? ' for the ' + Game.tourName(X.tour).toLowerCase() : '') + '.</p></section>';
}

/* ------------------------------------------------------------------ title backdrop */
var stars = [], podsBg = [];
function bgDraw(dt, t) {
  var w = bg.clientWidth, h = bg.clientHeight, d = Math.min(2, root.devicePixelRatio || 1), i, s;
  if (bg.width !== Math.round(w * d)) { bg.width = Math.round(w * d); bg.height = Math.round(h * d); stars.length = 0; }
  if (!stars.length) for (i = 0; i < 160; i++) stars.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 1.2, p: Math.random() * 6 });
  var g = bgx; g.setTransform(d, 0, 0, d, 0, 0);
  var sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#05070c'); sky.addColorStop(1, '#0c1220');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (i = 0; i < stars.length; i++) { s = stars[i]; g.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 0.7 + s.p)) * s.z * 0.6; g.fillStyle = '#dfe9ff'; g.fillRect(s.x * w, s.y * h, s.z, s.z); }
  g.globalAlpha = 1;
  var pr = Math.max(w, h) * 0.9, px = w * 0.5, py = h + pr * 0.72;
  var pg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.6, pr * 0.2, px, py, pr);
  pg.addColorStop(0, '#3c6a52'); pg.addColorStop(0.55, '#1d3a3a'); pg.addColorStop(1, '#0a1418');
  g.fillStyle = pg; g.beginPath(); g.arc(px, py, pr, 0, 6.2832); g.fill();
  g.strokeStyle = 'rgba(120,200,255,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, pr + 2, 0, 6.2832); g.stroke();
  if (Math.random() < dt * 0.7 && podsBg.length < 5) podsBg.push({ x: Math.random() * w, y: -20, v: 260 + Math.random() * 200, t: 0 });
  for (i = podsBg.length - 1; i >= 0; i--) {
    s = podsBg[i]; s.t += dt; s.y += s.v * dt; s.x -= s.v * 0.28 * dt;
    if (s.y > h * 0.86) { podsBg.splice(i, 1); continue; }
    var tg = g.createLinearGradient(s.x, s.y, s.x + 34, s.y - 120); tg.addColorStop(0, 'rgba(255,200,120,0.9)'); tg.addColorStop(1, 'rgba(255,120,40,0)');
    g.strokeStyle = tg; g.lineWidth = 3; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x + 34, s.y - 120); g.stroke();
    g.fillStyle = '#fff3d0'; g.beginPath(); g.arc(s.x, s.y, 2.6, 0, 6.2832); g.fill();
  }
}

/* ------------------------------------------------------------------ loop and boot */
var last = 0;
function frame(ts) {
  var dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
  if (S.screen === 'battle' && S.b) { tick(dt); R.draw(S.b, S.ui, S.paused ? dt * 0.25 : dt); }
  else if (S.screen === 'orbit' && S.o) { otick(dt); SV.draw(S.o, S.oui, S.paused ? dt * 0.25 : dt); }
  else {
    bgDraw(dt, ts / 1000); celeTick(dt);
    if (PV.b) { try { pvFrame(dt); } catch (e) { PV.b = null; toast('This preview could not be played.'); if (root.console) root.console.error(e); } }
  }
  root.requestAnimationFrame(frame);
}

function boot() {
  app = $('#app'); toastEl = $('#toast'); bg = $('#bg'); bgx = bg.getContext('2d');
  if (root.claude && typeof root.claude.use === 'function') root.claude.use('downloads').then(function (dl) { S.dl = dl || null; if (!dl && S.screen === 'title') draw(); }, function () { S.dl = null; if (S.screen === 'title') draw(); });
  try { var st = JSON.parse(store.getItem(SET_KEY) || 'null'); if (st) { S.set.sound = !!st.sound; S.set.music = !!st.music; S.set.speed = st.speed || 1; S.set.auto = !!st.auto; S.set.autodrop = !!st.autodrop; S.set.autoorbit = !!st.autoorbit; S.set.autopush = !!st.autopush; S.set.dshort = !!st.dshort; S.set.song = st.song && THEMES[st.song] ? st.song : null; } } catch (e) {}
  /* music may start only after the first tap or key; it goes quiet while the tab is hidden */
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { root.addEventListener(ev, function () { MUS.gest = true; if (S.set.music && (!MUS.I || AC.state !== 'running')) musicSync(); }, true); });
  document.addEventListener('visibilitychange', function () {
    if (!MUS.G) return;
    var g = MUS.G.out.gain, t = MUS.G.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.exponentialRampToValueAtTime(document.hidden ? 0.0001 : MUS.vol, t + (document.hidden ? 0.4 : 1.5));
  });
  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.classList.contains('off')) { if (el) toast(el.textContent.indexOf('RQ') >= 0 ? 'Not enough requisition yet.' : 'Not available.'); return; }
    var f = ACT[el.dataset.act];
    if (f) f(el.dataset, el, e);
    if ((S.screen === 'battle' || S.screen === 'orbit') && el.blur) el.blur();      /* keys belong to the fight, not to the last button pressed */
  });
  app.addEventListener('change', function (e) {
    var f = e.target && e.target.id === 'impfile' && e.target.files ? e.target.files[0] : null;
    if (!f) return;
    var n = Game.firstEmpty(store);
    if (!n) { toast('Every slot is in use. Erase one, then read the file in again.'); return; }
    var rd = new FileReader();
    rd.onload = function () { var er = Game.importText(store, String(rd.result || ''), n); toast(er || 'Read into slot ' + n + '.'); if (S.screen === 'title') draw(); };
    rd.onerror = function () { toast('That file could not be read. Nothing was changed.'); };
    rd.readAsText(f);
  });
  root.addEventListener('resize', function () { if (S.screen === 'battle') R.layout(); else if (S.screen === 'orbit') SV.layout(); else if (PV.b && PV.cv) R.layout(); });
  /* right click on a call-in button makes it a priority call-in, or takes it off */
  root.document.addEventListener('contextmenu', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('.supb') : null;
    if (!el || !S.b || S.screen !== 'battle') return;
    e.preventDefault();
    togglePrio(el.getAttribute('data-id'));
  });
  root.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'slotname') { if (e.key === 'Enter') { e.preventDefault(); ACT.slotnameok({ n: S.naming }); } else if (e.key === 'Escape') ACT.slotnameno(); return; }
    if ((e.key === '[' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) { e.preventDefault(); songStep(e.key === '[' ? -1 : 1); return; }
    if (S.screen === 'orbit' && S.o && !S.modal) { if (!e.ctrlKey && !e.metaKey && !e.altKey) okey(e); return; }
    if (S.screen !== 'battle' || !S.b) { if (e.key === 'Escape' && S.modal) { if ((S.modal === pvModal || S.modal === pvGallery) && PV.stack.length) ACT.pvback(); else ACT.closemodal(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var b = S.b, k = e.key.toLowerCase();
    if (e.shiftKey && /^Digit[0-9]$/.test(e.code || '')) { var dg = +e.code.slice(5), pid = b.supports[dg ? dg - 1 : 9]; if (pid) togglePrio(pid); }
    else if (k.length === 1 && k >= '0' && k <= '9') { var id = b.supports[k === '0' ? 9 : +k - 1]; if (id) pickSupport(id); }
    else if (k === 'escape') backOut();
    else if (k === 'enter' && b.phase === 'deploy' && S.ui.lz && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); dropNow(); }
    else if (k === 'q') ACT.ord({ id: 'push' });
    else if (k === 'w') ACT.ord({ id: 'hold' });
    else if (k === 'e') ACT.ord({ id: 'screen' });
    else if (k === 'g') ACT.ord({ id: 'escort' });
    else if (k === 'c') ACT.ordall();
    else if (k === 'tab') {
      var ids = roster(b).filter(function (id) { return canPick(b, id); }), at = ids.indexOf((S.ui.sel || [])[0]);
      if (ids.length) { e.preventDefault(); S.ui.sel = [ids[(at + (e.shiftKey ? ids.length - 1 : 1) + (at < 0 && e.shiftKey ? 1 : 0)) % ids.length]]; S.ui.arm = null; hud(true); }
    }
    else if (k === ' ') { e.preventDefault(); ACT.pause(); }
    else if (k === 'f') ACT.speed();
    else if (k === 'h') ACT.stance();
    else if (k === 'a') ACT.auto();
    else if (k === 'r') ACT.rot();
    else if (k === 'm') medNow();
  });
  draw();
  root.requestAnimationFrame(frame);
}

/* handles for driving the game from the console, since some panes throttle animation frames */
SF.dbg = {
  S: S, show: show, soundCheck: soundCheck, musicCheck: musicCheck, MUS: MUS, THEMES: THEMES,
  skirmish: function (cfg) {
    S.G = Game.skirmish(cfg && cfg.seed || 5);
    Object.assign(S.sk, { orbit: 'off' }, cfg || {});
    ACT.skplan();
    if (cfg && cfg.pod) { S.pod = []; S.res = []; cfg.pod.forEach(function (c) { var t = S.G.roster.filter(function (q) { return q.cls === c && S.pod.indexOf(q.id) < 0; })[0]; if (t) S.pod.push(t.id); }); }
    ACT.launch();
    if (cfg && cfg.seed) { S.b = Sim.create(Object.assign({}, S.b.spec, { seed: cfg.seed })); draw(); }
    return S.b;
  },
  land: function (x, y) { var b = S.b, p = x === undefined ? Sim.suggestLZ(b) : { x: x, y: y }; Sim.deploy(b, p.x, p.y); },
  play: function (sec, auto) {
    var b = S.b, n = Math.round(sec / STEP), t = 0;
    for (var i = 0; i < n && b.phase === 'fight'; i++) { Sim.step(b, STEP); if (i < n - 12) b.fx.length = 0; if (auto || b.prio.length) { t -= STEP; if (t <= 0) { t = 0.5; Sim.autoSupport(b, undefined, !auto); } } }
    tick(0); R.draw(b, S.ui, 0.016); hud(true);
    return { phase: b.phase, t: Math.round(b.t), enemies: b.enemies, alive: b.alive0, cp: Math.round(b.cp * 10) / 10 };
  },
  frame: function (dt) { if (S.b) { R.draw(S.b, S.ui, dt || 0.016); hud(true); } },
  d20: function (n) { if (S.b) S.b.rollQ = [].concat(n); return S.b ? S.b.rollQ : null; },
  /* the orbital run: a skirmish that flies it; oplay steps it (auto: the autopilot flies) and draws */
  orbit: function (cfg) { S.G = Game.skirmish(cfg && cfg.seed || 5); Object.assign(S.sk, { orbit: 'on' }, cfg || {}); ACT.skplan(); ACT.launch(); return S.o; },
  oplay: function (sec, auto) {
    var s = S.o, n = Math.round(sec / D.ORBIT.step), i;
    if (!s) return null;
    if (auto !== undefined) s.auto = !!auto;
    for (i = 0; i < n && s.phase === 'run'; i++) { Space.step(s, D.ORBIT.step); if (i < n - 12) s.fx.length = 0; }
    otick(0); SV.draw(s, S.oui, 0.016); ohud();
    return { phase: s.phase, t: Math.round(s.t), x: Math.round(s.car.x), hull: Math.round(100 * s.car.hp / s.car.max), kills: s.kills, grade: s.res ? s.res.k : Space.grade(s.car.hp / s.car.max).k };
  },
  ospawn: function (k, dx, y) { return S.o ? Space.spawn(S.o, k, S.o.car.x + (dx || 300), y === undefined ? S.o.car.y : y) : null; }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

})(window);
