/* Steelfall battlefield drawing. Canvas 2D, everything is drawn in code, no image files. */
(function (root) {
'use strict';
var SF = root.SF = root.SF || {};
var D = SF.D, Sim = SF.Sim, W = D.W, H = D.H;
var R = SF.Render = {};

var cv = null, ctx = null, dpr = 1, cw = 0, ch = 0;
var terrain = null, tctx = null, dark = null, dctx = null;
var parts = [], tracers = [], floats = [], rings = [], jets = [], beams = [], bolts = [], wxp = [];
var teles = [], gone = new WeakSet(), lifting = new WeakSet();      /* teleport columns; troopers already lifted out, and ones on their way */
var shake = 0, flash = 0, time = 0, vs = 1, ts = 1;
var cam = { x: 0, y: 0, s: 1, vw: W, vh: H, free: 0 };
var zoom = null, look = null;      /* the view easing out over new ground, and a spot of new ground a panning view shows first */
var small = false;      /* a preview's staged field (Sim.stage): fitted to the canvas however small it is */
R.cam = cam;

var PAL = {
  jungle: { base: '#1d3a23', blot: ['#17301c', '#254a2b', '#2d5631', '#132716'] },
  marsh:  { base: '#2b3526', blot: ['#232b1f', '#34402a', '#3b4a2e', '#1c231a'] },
  dunes:  { base: '#b9945a', blot: ['#c4a066', '#ad8850', '#cfae76', '#a37e49'] },
  ruins:  { base: '#4a4d52', blot: ['#42454a', '#54575c', '#3a3c40', '#5d6066'] },
  ash:    { base: '#2b2624', blot: ['#231f1e', '#35302d', '#3d3633', '#1b1817'] },
  tundra: { base: '#cfdbe6', blot: ['#dde7f0', '#c2d0dd', '#e8f0f6', '#b5c5d4'] },
  shard:  { base: '#241c38', blot: ['#1c1530', '#2e2446', '#382b54', '#171127'] },
  spore:  { base: '#2a1f2e', blot: ['#231a27', '#33263a', '#3d2c45', '#1c1420'] },
  wreck:  { base: '#6b6458', blot: ['#5e584d', '#78705f', '#837a68', '#4f4a41'] },
  static: { base: '#55603a', blot: ['#4b5533', '#606c42', '#6b784a', '#3f472b'] },
  void:   { base: '#120f1c', blot: ['#0d0a15', '#1a1528', '#221b33', '#08060e'] }
};
var BOOM = { explosive: ['#fff3c4', '#ffb347', '#ff6a1a'], fire: ['#fff0b0', '#ff8a2a', '#e0401a'], acid: ['#f2ffb0', '#b6e84a', '#5fae2a'],
  energy: ['#ffffff', '#8fe9ff', '#5a8cff'], kinetic: ['#fff8dc', '#e8d9a8', '#b8a880'], pierce: ['#fff8dc', '#e8d9a8', '#b8a880'], orbital: ['#ffffff', '#bff4ff', '#6ad0ff'], melee: ['#fff', '#ddd', '#aaa'] };

function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
function ring(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.stroke(); }
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); }
function ngon(g, x, y, r, n, rot) { g.beginPath(); for (var i = 0; i < n; i++) { var a = (rot || 0) + i / n * 6.2832; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }

/* ------------------------------------------------------------------ canvas and camera */
R.attach = function (canvas) { cv = canvas; ctx = cv.getContext('2d'); R.layout(); };
R.layout = function () {
  if (!cv) return;
  dpr = Math.min(2, root.devicePixelRatio || 1);
  cw = cv.clientWidth || 800; ch = cv.clientHeight || 450;
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  var s = scaleFor(W, H);
  if (!small && (W !== D.W || H !== D.H)) s = Math.min(s, scaleFor(D.W, D.H));      /* a grown field never brings the view in closer than the drop began */
  if (zoom) zoom.s1 = s; else cam.s = s;      /* while the view eases out over new ground, the ease owns the scale */
  cam.vw = cw / cam.s; cam.vh = ch / cam.s;
  clampCam();
};
/* the whole field when it fits at half size or better; otherwise a size a phone can read, and the view pans */
function scaleFor(w, h) { var fit = Math.min(cw / w, ch / h); return fit >= 0.5 ? fit : Math.max(fit, Math.min(ch / h, 0.72)); }
function clampCam() {
  cam.x = cam.vw >= W ? -(cam.vw - W) / 2 : Math.max(0, Math.min(W - cam.vw, cam.x));
  cam.y = cam.vh >= H ? -(cam.vh - H) / 2 : Math.max(0, Math.min(H - cam.vh, cam.y));
}
R.canPan = function () { return cam.vw < W - 1 || cam.vh < H - 1; };
R.pan = function (dx, dy) { cam.x -= dx / cam.s; cam.y -= dy / cam.s; cam.free = 4; clampCam(); };
R.toWorld = function (sx, sy) { return { x: sx / cam.s + cam.x, y: sy / cam.s + cam.y }; };
R.viewCenter = function () { return { x: cam.x + cam.vw / 2, y: cam.y + cam.vh / 2 }; };
R.center = function (x, y) { cam.x = x - cam.vw / 2; cam.y = y - cam.vh / 2; clampCam(); };

/* ------------------------------------------------------------------ terrain */
R.begin = function (b) {
  parts.length = tracers.length = floats.length = rings.length = jets.length = beams.length = bolts.length = teles.length = 0;
  gone = new WeakSet(); lifting = new WeakSet();
  shake = 0; flash = 0; cam.free = 0;
  W = b.W || D.W; H = b.H || D.H; zoom = null; look = null; small = !!b.stage; R.layout();      /* every drop starts on a field of the usual size */
  paintTerrain(b);
  initWeather(b);
  R.center(W / 2, H / 2);
};

function paintTerrain(b) {
  if (!terrain) { terrain = document.createElement('canvas'); tctx = terrain.getContext('2d'); }
  if (terrain.width !== W || terrain.height !== H) { terrain.width = W; terrain.height = H; }
  var g = tctx, rng = Sim.mkRng(((b.spec.seed || 1) ^ 0x9e3779b9) >>> 0);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
  paintGround(g, b, rng);
  paintFeatures(g, b, rng, null);
}

/* the ground itself over 0..W, 0..H: base colour, blots and the ground's own marks */
function paintGround(g, b, rng) {
  var pal = PAL[b.env], i, x, y;
  g.fillStyle = pal.base; g.fillRect(0, 0, W, H);
  for (i = 0; i < 240; i++) {
    g.globalAlpha = 0.12 + rng() * 0.25; g.fillStyle = pal.blot[Math.floor(rng() * pal.blot.length)];
    g.beginPath(); g.ellipse(rng() * W, rng() * H, 20 + rng() * 90, 14 + rng() * 60, rng() * 3.14, 0, 6.2832); g.fill();
  }
  g.globalAlpha = 1;
  switch (b.env) {
    case 'jungle':
      for (i = 0; i < 520; i++) { g.globalAlpha = 0.25 + rng() * 0.35; g.fillStyle = rng() < 0.3 ? '#3d7a3f' : '#2a5a2e'; g.beginPath(); g.ellipse(rng() * W, rng() * H, 2 + rng() * 5, 1 + rng() * 2, rng() * 3.14, 0, 6.2832); g.fill(); }
      break;
    case 'marsh':
      for (i = 0; i < 26; i++) { g.globalAlpha = 0.35; g.fillStyle = '#161d16'; g.beginPath(); g.ellipse(rng() * W, rng() * H, 18 + rng() * 40, 8 + rng() * 18, rng() * 3.14, 0, 6.2832); g.fill(); }
      g.strokeStyle = '#6a7a42'; g.lineWidth = 1;
      for (i = 0; i < 380; i++) { g.globalAlpha = 0.3 + rng() * 0.3; x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 3, y - 4 - rng() * 6); g.stroke(); }
      break;
    case 'dunes':
      for (i = 0; i < 16; i++) {
        var y0 = rng() * H, amp = 16 + rng() * 34, ph = rng() * 6;
        g.beginPath(); g.moveTo(-20, y0);
        for (x = 0; x <= W + 60; x += 60) g.lineTo(x, y0 + Math.sin(x * 0.008 + ph) * amp + Math.sin(x * 0.021 + ph * 2) * amp * 0.3);
        g.globalAlpha = 1; g.strokeStyle = 'rgba(96,64,26,0.22)'; g.lineWidth = 7; g.stroke();
        g.save(); g.translate(0, -5); g.strokeStyle = 'rgba(255,238,196,0.2)'; g.lineWidth = 2.5; g.stroke(); g.restore();
      }
      break;
    case 'ruins':
      g.globalAlpha = 1;
      var hy = [H * (0.22 + rng() * 0.1), H * (0.66 + rng() * 0.12)], vx = [W * (0.16 + rng() * 0.08), W * (0.47 + rng() * 0.08), W * (0.78 + rng() * 0.08)];
      g.fillStyle = '#34363a';
      hy.forEach(function (yy) { g.fillRect(0, yy - 27, W, 54); });
      vx.forEach(function (xx) { g.fillRect(xx - 27, 0, 54, H); });
      g.strokeStyle = 'rgba(220,190,90,0.3)'; g.lineWidth = 2; g.setLineDash([16, 14]);
      hy.forEach(function (yy) { g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); });
      vx.forEach(function (xx) { g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx, H); g.stroke(); });
      g.setLineDash([]);
      for (i = 0; i < 16; i++) { x = rng() * W; y = rng() * H; var bw = 50 + rng() * 80, bh = 40 + rng() * 70; g.fillStyle = 'rgba(30,31,34,0.28)'; g.fillRect(x, y, bw, bh); g.strokeStyle = 'rgba(120,124,130,0.35)'; g.lineWidth = 2; g.strokeRect(x, y, bw, bh); }
      for (i = 0; i < 360; i++) { g.globalAlpha = 0.3 + rng() * 0.3; g.fillStyle = rng() < 0.5 ? '#6a6d72' : '#2e3033'; g.fillRect(rng() * W, rng() * H, 1 + rng() * 4, 1 + rng() * 3); }
      break;
    case 'ash':
      g.lineWidth = 2; g.shadowColor = '#ff5a00'; g.shadowBlur = 9;
      for (i = 0; i < 13; i++) {
        x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y);
        var n = 4 + Math.floor(rng() * 5), a = rng() * 6.28;
        for (var k = 0; k < n; k++) { a += (rng() - 0.5) * 1.4; x += Math.cos(a) * (20 + rng() * 30); y += Math.sin(a) * (20 + rng() * 30); g.lineTo(x, y); }
        g.globalAlpha = 0.4 + rng() * 0.3; g.strokeStyle = '#ff7a2a'; g.stroke();
      }
      g.shadowBlur = 0;
      for (i = 0; i < 200; i++) { g.globalAlpha = 0.3 + rng() * 0.4; g.fillStyle = '#4a433f'; g.fillRect(rng() * W, rng() * H, 1 + rng() * 3, 1 + rng() * 2); }
      break;
    case 'tundra':
      for (i = 0; i < 9; i++) {
        x = rng() * W; y = rng() * H; var rr = 40 + rng() * 60;
        g.globalAlpha = 0.55; g.fillStyle = '#a9cbe6'; ngon(g, x, y, rr, 7, rng() * 6); g.fill();
        g.globalAlpha = 0.5; g.strokeStyle = '#f2f8fc'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - rr * 0.5, y - rr * 0.2); g.lineTo(x + rr * 0.3, y - rr * 0.4); g.moveTo(x - rr * 0.2, y + rr * 0.3); g.lineTo(x + rr * 0.5, y + rr * 0.1); g.stroke();
      }
      for (i = 0; i < 60; i++) { g.globalAlpha = 0.35 + rng() * 0.3; g.fillStyle = '#f4f8fb'; g.beginPath(); g.ellipse(rng() * W, rng() * H, 14 + rng() * 40, 5 + rng() * 10, (rng() - 0.5) * 0.5, 0, 6.2832); g.fill(); }
      break;
    case 'shard':
      g.shadowColor = '#5ad0e0'; g.shadowBlur = 8; g.lineWidth = 1.5;
      for (i = 0; i < 20; i++) {
        x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y);
        var a2 = rng() * 6.28;
        for (var q = 0; q < 6; q++) { a2 += (rng() - 0.5) * 0.9; x += Math.cos(a2) * 40; y += Math.sin(a2) * 40; g.lineTo(x, y); }
        g.globalAlpha = 0.2 + rng() * 0.2; g.strokeStyle = rng() < 0.6 ? '#5ad0e0' : '#b07af0'; g.stroke();
      }
      g.shadowBlur = 0;
      for (i = 0; i < 150; i++) { x = rng() * W; y = rng() * H; var sz = 2 + rng() * 4; g.globalAlpha = 0.4 + rng() * 0.4; g.fillStyle = rng() < 0.6 ? '#7ae0f0' : '#b07af0'; poly(g, [x, y - sz, x + sz * 0.6, y + sz, x - sz * 0.6, y + sz]); g.fill(); }
      break;
    case 'spore':      /* mycelium threads and small caps */
      g.lineWidth = 1;
      for (i = 0; i < 40; i++) {
        x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y);
        var ma = rng() * 6.28;
        for (var mq = 0; mq < 7; mq++) { ma += (rng() - 0.5) * 1.6; x += Math.cos(ma) * 22; y += Math.sin(ma) * 22; g.lineTo(x, y); }
        g.globalAlpha = 0.18 + rng() * 0.15; g.strokeStyle = '#d8c8e8'; g.stroke();
      }
      for (i = 0; i < 260; i++) { x = rng() * W; y = rng() * H; g.globalAlpha = 0.35 + rng() * 0.4; g.fillStyle = ['#8a4a9a', '#b86ac8', '#6a8a3a', '#c8a0d8'][Math.floor(rng() * 4)]; circle(g, x, y, 1.5 + rng() * 3); }
      break;
    case 'wreck':      /* scorch trails and scattered plating */
      for (i = 0; i < 10; i++) {
        x = rng() * W; y = rng() * H; var wa = rng() * 6.28, wl = 120 + rng() * 220;
        g.globalAlpha = 0.25; g.strokeStyle = '#2e2a24'; g.lineWidth = 14 + rng() * 14; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(wa) * wl, y + Math.sin(wa) * wl); g.stroke();
      }
      for (i = 0; i < 90; i++) {
        x = rng() * W; y = rng() * H; g.save(); g.translate(x, y); g.rotate(rng() * 6.28);
        g.globalAlpha = 0.5 + rng() * 0.3; g.fillStyle = rng() < 0.7 ? '#4f545a' : '#8a4a2a'; g.fillRect(-4 - rng() * 6, -2 - rng() * 3, 8 + rng() * 12, 4 + rng() * 6); g.restore();
      }
      break;
    case 'static':      /* grass and old strike scars */
      g.strokeStyle = '#7d8a50'; g.lineWidth = 1;
      for (i = 0; i < 520; i++) { g.globalAlpha = 0.25 + rng() * 0.35; x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 4, y - 5 - rng() * 7); g.stroke(); }
      for (i = 0; i < 12; i++) {
        x = rng() * W; y = rng() * H; var sr = 16 + rng() * 26, sgr = g.createRadialGradient(x, y, 1, x, y, sr);
        sgr.addColorStop(0, 'rgba(20,18,12,0.55)'); sgr.addColorStop(1, 'rgba(20,18,12,0)'); g.globalAlpha = 1; g.fillStyle = sgr; circle(g, x, y, sr);
      }
      break;
    case 'void':      /* glowing cracks and drifting specks */
      g.shadowColor = '#e05ab0'; g.shadowBlur = 8; g.lineWidth = 1.6;
      for (i = 0; i < 18; i++) {
        x = rng() * W; y = rng() * H; g.beginPath(); g.moveTo(x, y);
        var va2 = rng() * 6.28;
        for (var vq = 0; vq < 5; vq++) { va2 += (rng() - 0.5) * 1.2; x += Math.cos(va2) * (24 + rng() * 26); y += Math.sin(va2) * (24 + rng() * 26); g.lineTo(x, y); }
        g.globalAlpha = 0.25 + rng() * 0.25; g.strokeStyle = rng() < 0.6 ? '#e05ab0' : '#8a6ae0'; g.stroke();
      }
      g.shadowBlur = 0;
      for (i = 0; i < 180; i++) { g.globalAlpha = 0.3 + rng() * 0.5; g.fillStyle = rng() < 0.7 ? '#cfc8ff' : '#e05ab0'; g.fillRect(rng() * W, rng() * H, 1 + rng() * 1.5, 1 + rng() * 1.5); }
      break;
  }
  g.globalAlpha = 1; g.shadowBlur = 0;
}

/* what stands on the ground: pools, vents, hazards and cover; pick, when given, keeps only some of them (those on new ground) */
function paintFeatures(g, b, rng, pick) {
  var i;
  for (i = 0; i < b.zones.length; i++) if (b.zones[i].perm && (!pick || pick(b.zones[i]))) drawPoolBase(g, b.zones[i], rng);
  for (i = 0; i < b.vents.length; i++) {
    var v = b.vents[i];
    if (pick && !pick(v)) continue;
    g.fillStyle = '#120e0d'; ngon(g, v.x, v.y, 24, 9, rng() * 6); g.fill();
    g.strokeStyle = '#5a2a12'; g.lineWidth = 3; ngon(g, v.x, v.y, 26, 9, rng() * 6); g.stroke();
  }
  for (i = 0; i < b.haz.length; i++) {
    var hz = b.haz[i];
    if (pick && !pick(hz)) continue;
    if (hz.k === 'spore') { g.fillStyle = '#3a2440'; ngon(g, hz.x, hz.y, 20, 9, rng() * 6); g.fill(); g.strokeStyle = '#6a3a7a'; g.lineWidth = 2; ring(g, hz.x, hz.y, 22); }
    else if (hz.k === 'pylon') {
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(hz.x + 5, hz.y + 6, 16, 13, 0, 0, 6.2832); g.fill();
      g.strokeStyle = '#8a8f80'; g.lineWidth = 3; g.strokeRect(hz.x - 13, hz.y - 13, 26, 26);
      g.beginPath(); g.moveTo(hz.x - 13, hz.y - 13); g.lineTo(hz.x + 13, hz.y + 13); g.moveTo(hz.x + 13, hz.y - 13); g.lineTo(hz.x - 13, hz.y + 13); g.stroke();
      g.globalAlpha = 0.5; g.strokeStyle = '#e8e070'; g.lineWidth = 1; g.setLineDash([4, 6]); ring(g, hz.x, hz.y, 85); g.setLineDash([]); g.globalAlpha = 1;
    } else if (hz.k === 'well') {
      var wg = g.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, hz.r);
      wg.addColorStop(0, 'rgba(0,0,0,0.85)'); wg.addColorStop(0.25, 'rgba(40,10,50,0.5)'); wg.addColorStop(1, 'rgba(40,10,50,0)');
      g.fillStyle = wg; circle(g, hz.x, hz.y, hz.r);
    }
  }
  for (i = 0; i < b.obst.length; i++) if (!b.obst[i].pod && (!pick || pick(b.obst[i]))) drawObst(g, b.obst[i], D.ENVS[b.env].obst, rng);
}

/* darker toward the edges of the field; drawn each frame so it follows the field when it grows */
var vgc = null, vgW = 0, vgH = 0;
function vignette(g) {
  if (!vgc || vgW !== W || vgH !== H) {
    vgW = W; vgH = H;
    vgc = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.72);
    vgc.addColorStop(0, 'rgba(0,0,0,0)'); vgc.addColorStop(1, 'rgba(0,0,0,0.34)');
  }
  g.fillStyle = vgc; g.fillRect(0, 0, W, H);
}

/* new ground opened: paint the new strip beside the old ground without touching it, then ease the view out over the whole field */
function growField(b) {
  var ow = W, oh = H, nw = b.W, nh = b.H, k, i;
  var nt = document.createElement('canvas'); nt.width = nw; nt.height = nh;
  var g = nt.getContext('2d'), pal = PAL[b.env];
  g.fillStyle = pal.base; g.fillRect(0, 0, nw, nh);
  g.drawImage(terrain, 0, 0);
  var strips = [];
  if (nw > ow) strips.push([ow, 0, nw - ow, nh]);
  if (nh > oh) strips.push([0, oh, ow, nh - oh]);
  for (k = 0; k < strips.length; k++) {
    var s = strips[k];
    g.save(); g.beginPath(); g.rect(s[0], s[1], s[2], s[3]); g.clip(); g.translate(s[0], s[1]);
    W = s[2]; H = s[3];
    paintGround(g, b, Sim.mkRng(((b.spec.seed || 1) ^ (0x2545f491 * (b.grown + k))) >>> 0));
    g.restore();
  }
  W = nw; H = nh;
  /* soft blots across the seam so the old ground runs into the new */
  var rng = Sim.mkRng(((b.spec.seed || 1) ^ (0x6c8e9cf5 + b.grown)) >>> 0), east = nw > ow;
  for (i = 0; i < 70; i++) {
    var sx = east ? ow + (rng() - 0.5) * 90 : rng() * nw, sy = east ? rng() * nh : oh + (rng() - 0.5) * 90;
    g.globalAlpha = 0.12 + rng() * 0.2; g.fillStyle = pal.blot[Math.floor(rng() * pal.blot.length)];
    g.beginPath(); g.ellipse(sx, sy, 24 + rng() * 60, 16 + rng() * 40, rng() * 3.14, 0, 6.2832); g.fill();
  }
  g.globalAlpha = 1;
  paintFeatures(g, b, rng, function (o) { return o.x >= ow || o.y >= oh; });
  terrain = nt; tctx = g;
  zoom = { t: 0, dur: 1.4, s0: cam.s, s1: cam.s };
  look = { x: (strips[0][0] + strips[0][2] / 2 + b.cx) / 2, y: (strips[0][1] + strips[0][3] / 2 + b.cy) / 2, t: 3.6 };      /* halfway from the squad to the new ground */
  R.layout();
}

function drawPoolBase(g, z, rng) {
  g.fillStyle = '#31461c';
  g.beginPath();
  for (var i = 0; i <= 14; i++) { var a = i / 14 * 6.2832, r = z.r * (0.86 + rng() * 0.2); if (i) g.lineTo(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r * 0.9); else g.moveTo(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r * 0.9); }
  g.closePath(); g.fill();
  var gr = g.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.r * 0.85);
  gr.addColorStop(0, 'rgba(170,230,60,0.75)'); gr.addColorStop(1, 'rgba(90,150,30,0.25)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(z.x, z.y, z.r * 0.82, z.r * 0.72, 0, 0, 6.2832); g.fill();
}

function drawObst(g, o, kind, rng) {
  var x = o.x, y = o.y, r = o.r, i, a;
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x + 4, y + 5, r * 1.05, r * 0.95, 0, 0, 6.2832); g.fill();
  switch (kind) {
    case 'tree':
      for (i = 0; i < 5; i++) { a = rng() * 6.28; g.fillStyle = ['#164a22', '#1c5a2a', '#226b31', '#12401c'][i % 4]; circle(g, x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35, r * (0.6 + rng() * 0.25)); }
      g.fillStyle = 'rgba(120,200,110,0.3)'; circle(g, x - r * 0.25, y - r * 0.3, r * 0.4);
      break;
    case 'stump':
      g.fillStyle = '#3a2e22'; ngon(g, x, y, r, 8, rng() * 6); g.fill();
      g.fillStyle = '#5a4630'; circle(g, x, y, r * 0.6); g.strokeStyle = '#2a2018'; g.lineWidth = 1.5; ring(g, x, y, r * 0.35);
      g.strokeStyle = '#2f251b'; g.lineWidth = 3;
      for (i = 0; i < 4; i++) { a = rng() * 6.28; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); g.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5); g.stroke(); }
      break;
    case 'rock':
      g.fillStyle = '#8a6c44'; ngon(g, x, y, r, 7, rng() * 6); g.fill();
      g.fillStyle = '#a98a5c'; ngon(g, x - r * 0.2, y - r * 0.25, r * 0.55, 5, rng() * 6); g.fill();
      break;
    case 'rubble':
      g.save(); g.translate(x, y); g.rotate(rng() * 1.57);
      g.fillStyle = '#6c7076'; g.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
      g.fillStyle = '#2c2e31'; g.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2);
      g.fillStyle = '#85898f'; g.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 0.22); g.fillRect(-r * 0.85, -r * 0.85, r * 0.22, r * 1.7);
      g.fillStyle = '#56595e'; g.fillRect(-r * 0.3, -r * 0.1, r * 0.7, r * 0.5);
      g.restore();
      break;
    case 'basalt':
      for (i = 0; i < 4; i++) { a = rng() * 6.28; g.fillStyle = ['#3d3835', '#4a4440', '#322e2c', '#57504b'][i]; ngon(g, x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, r * 0.62, 6, 0.5); g.fill(); }
      break;
    case 'ice':
      g.fillStyle = '#8fb8d8'; ngon(g, x, y, r, 6, rng() * 6); g.fill();
      g.fillStyle = '#d8ecf8'; ngon(g, x - r * 0.2, y - r * 0.2, r * 0.5, 4, rng() * 6); g.fill();
      break;
    case 'crystal':
      g.shadowColor = '#7ae0f0'; g.shadowBlur = 12;
      for (i = 0; i < 4; i++) {
        a = rng() * 6.28; var l = r * (0.7 + rng() * 0.5), cx = x + Math.cos(a) * r * 0.25, cy = y + Math.sin(a) * r * 0.25;
        g.fillStyle = i % 2 ? '#8f6ae0' : '#4fc6dc';
        poly(g, [cx + Math.cos(a) * l, cy + Math.sin(a) * l, cx + Math.cos(a + 2.3) * l * 0.5, cy + Math.sin(a + 2.3) * l * 0.5, cx + Math.cos(a - 2.3) * l * 0.5, cy + Math.sin(a - 2.3) * l * 0.5]); g.fill();
      }
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.6)'; circle(g, x, y, r * 0.18);
      break;
    case 'cap':      /* a giant mushroom from above */
      g.fillStyle = '#5a2e66'; circle(g, x, y, r * 1.05);
      g.fillStyle = '#7e449a'; circle(g, x - r * 0.15, y - r * 0.15, r * 0.82);
      g.fillStyle = '#e8d4f0';
      for (i = 0; i < 5; i++) { a = rng() * 6.28; circle(g, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * (0.08 + rng() * 0.08)); }
      break;
    case 'hull':      /* a slab of warship hull, rusted and riveted */
      g.save(); g.translate(x, y); g.rotate(rng() * 3.14);
      g.fillStyle = '#4a4f55'; g.fillRect(-r * 1.15, -r * 0.7, r * 2.3, r * 1.4);
      g.fillStyle = '#5f666e'; g.fillRect(-r * 1.15, -r * 0.7, r * 2.3, r * 0.28);
      g.fillStyle = '#8a4a2a'; g.fillRect(-r * 0.3, -r * 0.2, r * 0.9, r * 0.6);
      g.fillStyle = '#2a2d31'; for (i = 0; i < 5; i++) circle(g, -r * 0.9 + i * r * 0.45, r * 0.45, 1.6);
      g.restore();
      break;
    case 'tower':      /* the stub of a fallen lightning tower */
      g.fillStyle = '#3a3f35'; g.fillRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
      g.strokeStyle = '#8a8f80'; g.lineWidth = 2.2; g.strokeRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
      g.beginPath(); g.moveTo(x - r * 0.8, y - r * 0.8); g.lineTo(x + r * 0.8, y + r * 0.8); g.moveTo(x + r * 0.8, y - r * 0.8); g.lineTo(x - r * 0.8, y + r * 0.8); g.stroke();
      break;
    case 'monolith':      /* a dark stone the Rift has lifted */
      g.shadowColor = '#e05ab0'; g.shadowBlur = 10; g.fillStyle = '#1e1a2a'; ngon(g, x, y, r, 5, rng() * 6); g.fill();
      g.shadowBlur = 0; g.strokeStyle = 'rgba(224,90,176,0.6)'; g.lineWidth = 1.5; ngon(g, x, y, r, 5, rng() * 6); g.stroke();
      break;
  }
}

function decal(x, y, r, strong) {
  if (!tctx) return;
  var g = tctx, gr = g.createRadialGradient(x, y, r * 0.1, x, y, r);
  gr.addColorStop(0, 'rgba(8,6,5,' + (strong ? 0.75 : 0.5) + ')'); gr.addColorStop(0.6, 'rgba(15,12,10,' + (strong ? 0.4 : 0.22) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
}

/* ------------------------------------------------------------------ effects from the engine */
function spark(x, y, n, cols, spd, life, size, kind) {
  for (var i = 0; i < n && parts.length < 800; i++) {
    var a = Math.random() * 6.2832, v = spd * (0.3 + Math.random() * 0.7);
    parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: life * (0.5 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), c: cols[Math.floor(Math.random() * cols.length)], k: kind || 'spark' });
  }
}
function floatText(x, y, s, c, big) { floats.push({ x: x, y: y, s: s, c: c, t: 0, big: big }); }
/* a trooper lifted out by teleport: a column of light, a flash where they stood, sparks that rise; f.u is the unit */
function teleOut(f) {
  teles.push({ x: f.x, y: f.y, r: f.r || 9, t: 0, life: 0.95, u: f.u || null });
  rings.push({ x: f.x, y: f.y, r: 34, c: '#d8b8ff', t: 0, life: 0.5, fill: '#ffffff' });
  rings.push({ x: f.x, y: f.y, r: 64, c: '#8fe9ff', t: 0, life: 0.8, rev: 1 });
  for (var i = 0; i < 22 && parts.length < 800; i++) parts.push({ x: f.x + (Math.random() - 0.5) * 18, y: f.y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 24, vy: -120 - Math.random() * 280, t: 0, life: 0.5 + Math.random() * 0.5, size: 1.5 + Math.random() * 2.5, c: ['#ffffff', '#d8b8ff', '#8fe9ff', '#b07af0'][i % 4], k: 'glow' });
  R.sound && R.sound('tele');
}

function consume(b) {
  var f, i;
  for (i = 0; i < b.fx.length; i++) {
    f = b.fx[i];
    switch (f.k) {
      case 'tracer':
        tracers.push({ x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, c: f.c, w: f.w || 1.2, t: 0 });
        if (!f.snd && f.m) R.sound && R.sound('shot');
        if (f.m && parts.length < 800) parts.push({ x: f.x1, y: f.y1, vx: 0, vy: 0, t: 0, life: 0.06, size: 4 + f.w, c: '#fff6d0', k: 'glow' });
        break;
      case 'boom': {
        var cols = BOOM[f.c] || BOOM.explosive, small = f.r < 30;
        rings.push({ x: f.x, y: f.y, r: f.r, c: cols[1], t: 0, life: 0.35, fill: cols[0] });
        spark(f.x, f.y, small ? 5 : 14, cols, f.r * 3.2, 0.45, small ? 2.2 : 3.4);
        if (!small) spark(f.x, f.y, 5, ['rgba(60,55,50,0.55)', 'rgba(90,84,78,0.45)'], f.r * 0.9, 1.1, f.r * 0.32, 'smoke');
        if (f.c !== 'acid' && f.c !== 'energy') decal(f.x, f.y, f.r * 0.8, false);
        shake = Math.max(shake, Math.min(9, f.r * 0.11));
        R.sound && R.sound(small ? 'pop' : 'boom');
        break;
      }
      case 'beam':
        beams.push({ x: f.x, y: f.y, r: f.r, t: 0, life: 0.7 });
        rings.push({ x: f.x, y: f.y, r: f.r * 1.5, c: '#bff4ff', t: 0, life: 0.6, fill: '#ffffff' });
        spark(f.x, f.y, 40, BOOM.orbital, 420, 0.7, 4);
        spark(f.x, f.y, 12, ['rgba(60,55,50,0.6)'], 80, 1.6, 24, 'smoke');
        decal(f.x, f.y, f.r * 1.15, true); shake = 16; flash = 0.75;
        R.sound && R.sound('lance');
        break;
      case 'ion':
        rings.push({ x: f.x, y: f.y, r: f.r, c: '#8fe9ff', t: 0, life: 0.7, fill: '#c8f6ff' });
        rings.push({ x: f.x, y: f.y, r: f.r * 0.6, c: '#ffffff', t: 0, life: 0.45 });
        spark(f.x, f.y, 36, BOOM.energy, 300, 0.6, 2.6); flash = 0.35; shake = 6;
        R.sound && R.sound('zap');
        break;
      case 'bolt':
        bolts.push({ x: f.x, y: f.y, t: 0, life: 0.28, seed: Math.random() * 1000 });
        rings.push({ x: f.x, y: f.y, r: f.r, c: '#dff6ff', t: 0, life: 0.3, fill: '#ffffff' });
        spark(f.x, f.y, 14, BOOM.energy, 200, 0.4, 2.4); decal(f.x, f.y, f.r * 0.7, false); flash = Math.max(flash, 0.45); shake = Math.max(shake, 5);
        R.sound && R.sound('zap');
        break;
      case 'podhit':
        rings.push({ x: f.x, y: f.y, r: f.r * 1.25, c: '#ffd9a0', t: 0, life: 0.5, fill: '#fff3d0' });
        spark(f.x, f.y, 30, BOOM.explosive, 380, 0.6, 3.6);
        spark(f.x, f.y, 14, ['rgba(120,105,85,0.5)', 'rgba(80,72,62,0.5)'], 110, 1.5, 22, 'smoke');
        decal(f.x, f.y, f.r * 0.9, true); shake = 13; flash = Math.max(flash, 0.3);
        R.sound && R.sound('pod');
        break;
      case 'die': {
        var dc = { brood: ['#c8e04a', '#8cae2a', '#b04a8c'], choir: ['#ffd27a', '#ff8a3a', '#8a8f96'], severed: ['#b9a070', '#8a2a22', '#6b6a3f'], veiled: ['#ffffff', '#8fe9ff', '#b07af0'], bloom: ['#7ac84a', '#4f9a3a', '#f2a0d0'], ashen: ['#ffb03a', '#b8442a', '#4a3a34'] }[f.f] || BOOM.kinetic;
        spark(f.x, f.y, f.s ? 34 : 7, dc, f.s ? 320 : 130, f.s ? 0.9 : 0.4, f.s ? 4 : 2.4);
        if (f.s) { rings.push({ x: f.x, y: f.y, r: f.r * 2.4, c: dc[0], t: 0, life: 0.5, fill: dc[0] }); decal(f.x, f.y, f.r * 1.6, true); shake = Math.max(shake, 10); R.sound && R.sound('boom'); }
        else if ((f.f === 'brood' || f.f === 'bloom') && tctx) { tctx.fillStyle = f.f === 'bloom' ? 'rgba(70,130,40,0.35)' : 'rgba(120,150,40,0.35)'; tctx.beginPath(); tctx.ellipse(f.x, f.y, f.r * 1.2, f.r * 0.8, Math.random() * 3, 0, 6.2832); tctx.fill(); }
        break;
      }
      case 'down': floatText(f.x, f.y - 18, 'MAN DOWN', '#ff5a4a', true); spark(f.x, f.y, 8, ['#ff5a4a', '#ffb0a0'], 90, 0.5, 2.5); R.sound && R.sound('down'); break;
      case 'text': floatText(f.x, f.y, f.s, f.c, f.big); break;
      case 'tele': teleOut(f); break;
      case 'telein':
        teles.push({ x: f.x, y: f.y, r: 12, t: 0, life: 0.8, inb: true });
        rings.push({ x: f.x, y: f.y, r: 70, c: '#d8b8ff', t: 0, life: 0.6, rev: 1 }); rings.push({ x: f.x, y: f.y, r: 30, c: '#ffffff', t: 0, life: 0.4, fill: '#ffffff' });
        for (var ti = 0; ti < 18 && parts.length < 800; ti++) parts.push({ x: f.x + (Math.random() - 0.5) * 30, y: f.y - 60 - Math.random() * 160, vx: 0, vy: 160 + Math.random() * 160, t: 0, life: 0.45, size: 1.5 + Math.random() * 2, c: ['#ffffff', '#d8b8ff', '#8fe9ff'][ti % 3], k: 'glow' });
        flash = Math.max(flash, 0.12); R.sound && R.sound('tele');
        break;
      case 'say': floats.push({ x: f.x, y: f.y, s: f.s, c: f.c, t: 0, life: 2.4 }); break;
      case 'ring': rings.push({ x: f.x, y: f.y, r: f.r, c: f.c, t: 0, life: 0.6 }); break;
      case 'flame':
        for (var q = 0; q < 5 && parts.length < 800; q++) {
          var fa = f.a + (Math.random() - 0.5) * f.w * 2, fv = f.r * (1.6 + Math.random() * 1.2);
          parts.push({ x: f.x + Math.cos(f.a) * 10, y: f.y + Math.sin(f.a) * 10, vx: Math.cos(fa) * fv, vy: Math.sin(fa) * fv, t: 0, life: 0.42, size: 5 + Math.random() * 5, c: BOOM.fire[Math.floor(Math.random() * 3)], k: 'fire' });
        }
        break;
      case 'slash': rings.push({ x: f.x, y: f.y, r: f.big ? 60 : 9, c: f.side === 0 ? '#e8f0ff' : '#ffb0a0', t: 0, life: 0.18 }); break;
      case 'emerge': spark(f.x, f.y, 5, ['#d8c8a8', '#a89878'], 60, 0.4, 2.5); break;
      case 'burst': spark(f.x, f.y, 16, ['#6a4a2a', '#8a6a3a', '#c8e04a'], 190, 0.5, 3.4); decal(f.x, f.y, 18, false); shake = Math.max(shake, 4); break;
      case 'dig': spark(f.x, f.y, 10, ['#6a4a2a', '#8a6a3a'], 100, 0.5, 3); decal(f.x, f.y, 14, false); break;
      case 'digwarn': rings.push({ x: f.x, y: f.y, r: 26, c: '#c8e04a', t: 0, life: 1.2, rev: 1 }); break;
      case 'blink': rings.push({ x: f.x, y: f.y, r: 26, c: '#b07af0', t: 0, life: 0.35 }); spark(f.x, f.y, 10, ['#b07af0', '#8fe9ff'], 120, 0.35, 2.2); break;
      case 'alert': floatText(f.x, f.y - 40, '!', '#ff5a4a', true); rings.push({ x: f.x, y: f.y, r: 120, c: '#ff5a4a', t: 0, life: 0.8 }); R.sound && R.sound('alert'); break;
      case 'mark': rings.push({ x: f.x, y: f.y, r: 30, c: '#ff3a5a', t: 0, life: 0.5, rev: 1 }); break;
      case 'muzzle': spark(f.x + Math.cos(f.a) * 12, f.y + Math.sin(f.a) * 12, 6, ['#ffd27a', '#fff'], 90, 0.25, 2.5); break;
      case 'd20': floatText(f.x, f.y, 'D20: ' + f.n + (f.mega ? '  MEGA' : ''), f.mega ? b.fac.accent : '#d8e0ea', true); break;
      case 'mega': {
        var ma2 = b.fac.accent;
        rings.push({ x: f.x, y: f.y, r: f.r * 5, c: ma2, t: 0, life: 0.9, fill: ma2 });
        rings.push({ x: f.x, y: f.y, r: f.r * 3, c: '#ffffff', t: 0, life: 0.6 });
        rings.push({ x: f.x, y: f.y, r: f.r * 7, c: ma2, t: 0, life: 1.3, rev: 1 });
        spark(f.x, f.y, 60, [ma2, '#ffffff', ma2], 380, 0.9, 4);
        decal(f.x, f.y, f.r * 1.4, true); shake = Math.max(shake, 14); flash = Math.max(flash, 0.4);
        floatText(f.x, f.y - f.r * 2 - 14, 'MEGA EVOLUTION', ma2, true);
        R.sound && R.sound('horn');
        break;
      }
      case 'wave': {
        var wp = [[W / 2, 40], [W - 90, H / 2], [W / 2, H - 40], [90, H / 2]][f.side];
        floatText(wp[0], wp[1], 'WAVE ' + f.n, '#ff8a4a', true); R.sound && R.sound('horn'); break;
      }
    }
    if (f.snd && R.sound) R.sound(f.snd);
  }
  b.fx.length = 0;
}

/* ------------------------------------------------------------------ units */
var WEAPON = {
  rifle: [0.3, 1.6, 2.2, '#11161c'], heavy: [0.2, 1.8, 3.8, '#11161c'], sniper: [0.3, 2.7, 1.6, '#11161c'], medic: [0.3, 1.0, 1.8, '#11161c'],
  engineer: [0.3, 1.5, 2.6, '#1f6f80'], flamer: [0.2, 1.4, 4.2, '#5a2a12'], vanguard: [0.2, 1.3, 3.2, '#3a4250'], scout: [0.3, 1.2, 1.6, '#11161c'], grenadier: [0.2, 1.3, 4.6, '#2a3a2a'],
  psychic: [0.3, 0.8, 1.6, '#4a2a6a'], rigger: [0.3, 1.2, 2.0, '#11161c'], jumper: [0.25, 1.3, 3.4, '#2a1a20']
};

function drawItem(g, it) {
  var I = D.ITEMS[it.k], s = 7 + Math.sin(time * 5 + it.id) * 1.2;
  if (it.life - it.t < 5 && Math.sin(time * 18) < 0) return;      /* blinks when about to vanish */
  g.save(); g.translate(it.x, it.y);
  g.fillStyle = I.color; g.globalAlpha = 0.22; circle(g, 0, 0, s + 7); g.globalAlpha = 1;
  g.rotate(time * 1.5);
  g.fillStyle = '#10161e'; g.strokeStyle = I.color; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -s); g.lineTo(s, 0); g.lineTo(0, s); g.lineTo(-s, 0); g.closePath(); g.fill(); g.stroke();
  g.rotate(-time * 1.5);
  g.fillStyle = I.color; g.font = '700 9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(I.mark, 0, 0.5);
  g.restore();
}

function drawTrooper(g, u) {
  var c = u.c, r = u.r, col = c.color;
  g.save(); g.translate(u.x, u.y);
  if (cheering) g.translate(0, -Math.abs(Math.sin(time * 7 + u.id * 1.3)) * 4);
  if (u.aug && u.aug.nanite) { g.strokeStyle = 'rgba(111,214,154,0.22)'; g.lineWidth = 1.5; g.setLineDash([4, 6]); ring(g, 0, 0, u.aug.nanite.rad); g.setLineDash([]); }
  g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(2, 3, r, r * 0.8, 0, 0, 6.2832); g.fill();
  g.strokeStyle = col; g.globalAlpha = 0.5; g.lineWidth = 1.4; ring(g, 0, 0, r + 4.5); g.globalAlpha = 1;
  if (u.buffT > 0) { g.strokeStyle = '#ffd27a'; g.lineWidth = 2; ring(g, 0, 0, r + 7); }
  if (u.shield > 0) { g.strokeStyle = 'rgba(127,216,255,0.8)'; g.lineWidth = 1.4; g.setLineDash([5, 3]); ring(g, 0, 0, r + 6); g.setLineDash([]); }
  if (u.shakeT > 0) { g.strokeStyle = '#c8a8ff'; g.lineWidth = 2; g.setLineDash([2, 4]); ring(g, Math.sin(time * 40) * 1.2, 0, r + 8); g.setLineDash([]); }
  if (u.furyT > 0) { g.strokeStyle = '#ff5a3a'; g.lineWidth = 2.4; ring(g, 0, 0, r + 8 + Math.sin(time * 14)); }
  else if (u.steelT > 0) { g.strokeStyle = '#ffe08a'; g.lineWidth = 1.6; ring(g, 0, 0, r + 8); }
  if (u.wardT > 0) { g.fillStyle = 'rgba(127,216,255,0.13)'; circle(g, 0, 0, r + 9); g.strokeStyle = 'rgba(127,216,255,0.9)'; g.lineWidth = 2; ring(g, 0, 0, r + 9); }
  if (u.rallyT > 0) { g.strokeStyle = '#ffd27a'; g.lineWidth = 1.6; g.setLineDash([3, 3]); ring(g, 0, 0, r + 11.5); g.setLineDash([]); }
  if (u.cls === 'psychic') { g.strokeStyle = 'rgba(211,140,255,' + (0.3 + 0.25 * Math.sin(time * 5 + u.id)) + ')'; g.lineWidth = 1.2; ring(g, 0, 0, r + 2.5); }
  if (u.officer) {      /* rank marks above the trooper: gold pips for Lieutenants and Captain, white stars from Major */
    var fld = u.off >= 4, np = fld ? u.off - 3 : u.off;
    g.fillStyle = fld ? '#f4f8ff' : '#ffd24a'; g.strokeStyle = fld ? '#2a3442' : '#3a2a06'; g.lineWidth = 1;
    for (var pi = 0; pi < np; pi++) {
      var px = (pi - (np - 1) / 2) * 8.5;
      if (fld) star(g, px, -r - 17, 4.4); else ngon(g, px, -r - 17, 3.6, 4, 0);
      g.fill(); g.stroke();
    }
  }
  g.rotate(u.a);
  if (c.big) {
    g.fillStyle = '#1a2028'; g.fillRect(-r * 0.5, -r * 1.25, r * 1.1, r * 0.6); g.fillRect(-r * 0.5, r * 0.65, r * 1.1, r * 0.6);
    g.fillStyle = '#39424f'; ngon(g, 0, 0, r * 0.95, 6, 0); g.fill();
    g.fillStyle = col; g.fillRect(-r * 0.2, -r * 0.6, r * 0.5, r * 1.2);
    g.fillStyle = '#11161c'; g.fillRect(r * 0.3, -r * 0.95, r * 1.3, 4); g.fillRect(r * 0.3, r * 0.7, r * 1.3, 4);
    g.fillStyle = '#8fe9ff'; g.fillRect(r * 0.35, -r * 0.2, r * 0.25, r * 0.4);
  } else {
    var w = WEAPON[u.cls] || WEAPON.rifle;
    g.fillStyle = w[3]; g.fillRect(r * w[0], r * 0.3, r * w[1], w[2]);
    if (u.cls === 'flamer') { g.fillStyle = '#8a4a1a'; circle(g, -r * 0.75, 0, r * 0.5); g.fillStyle = '#ffb347'; circle(g, r * 1.65, r * 0.3 + 2, 1.8); }
    if (u.cls === 'engineer') { g.fillStyle = '#8fe9ff'; circle(g, r * 1.8, r * 0.3 + 1.3, 1.6); }
    if (u.cls === 'psychic') { g.fillStyle = '#f0d6ff'; circle(g, r * 1.2, r * 0.3 + 0.8, 1.8); }
    if (u.cls === 'jumper') { g.fillStyle = '#3a3f4a'; g.fillRect(-r * 1.15, -r * 0.55, r * 0.45, r * 0.4); g.fillRect(-r * 1.15, r * 0.15, r * 0.45, r * 0.4); g.fillStyle = '#ffb36b'; circle(g, -r * 1.25, -r * 0.35, 1.3); circle(g, -r * 1.25, r * 0.35, 1.3); }
    g.fillStyle = '#242c38'; g.beginPath(); g.ellipse(0, 0, r * 0.72, r, 0, 0, 6.2832); g.fill();
    g.fillStyle = col; circle(g, -1, -r * 0.74, r * 0.4); circle(g, -1, r * 0.74, r * 0.4);
    g.fillStyle = '#e6ecf2'; circle(g, 0.5, 0, r * 0.52);
    g.fillStyle = col; circle(g, 0, 0, r * 0.4);
    g.fillStyle = '#0c1118'; g.fillRect(r * 0.12, -r * 0.3, r * 0.3, r * 0.6);
    if (u.cls === 'vanguard') { g.strokeStyle = '#dfe8f4'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r + 3, -1, 1); g.stroke(); }
    if (u.cls === 'medic') { g.fillStyle = '#ffffff'; g.fillRect(-r * 0.75, -1.2, r * 0.5, 2.4); g.fillRect(-r * 0.62, -r * 0.25, 2.4, r * 0.5); }
    if (u.cls === 'scout') { g.strokeStyle = '#cfd8e6'; g.lineWidth = 1; g.beginPath(); g.moveTo(-r * 0.4, -r * 0.5); g.lineTo(-r * 1.2, -r * 1.1); g.stroke(); }
    if (u.cls === 'rigger') { g.strokeStyle = '#cfd8e6'; g.lineWidth = 1; g.beginPath(); g.moveTo(-r * 0.4, r * 0.5); g.lineTo(-r * 1.1, r * 1.2); g.stroke(); g.fillStyle = '#8fa8ff'; circle(g, -r * 1.1, r * 1.2, 1.4); }
  }
  g.restore();
}

function star(g, x, y, r) {
  g.beginPath();
  for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.closePath();
}

/* turrets: the gun sentry, and the rocket, flame and arc turrets from their pods */
var TCOL = { rocket: '#ffb347', flame: '#f0743a', arc: '#9fe8ff' };
function drawTurret(g, u) {
  var r = u.r, col = TCOL[u.key] || '#58c7d9';
  if (u.key === 'drone') return drawDrone(g, u);
  if (u.key === 'weather') return drawMast(g, u);
  g.save(); g.translate(u.x, u.y); g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.3)'; circle(g, 2, 3, r);
  g.strokeStyle = col; g.globalAlpha = 0.5; g.lineWidth = 1.2; ring(g, 0, 0, r + 4); g.globalAlpha = 1;
  g.strokeStyle = '#2a323c'; g.lineWidth = 3;
  for (var i = 0; i < 3; i++) { var a = i * 2.094 + 0.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3)); g.stroke(); }
  g.rotate(u.a);
  g.fillStyle = '#11161c';
  if (u.key === 'rocket') { g.fillRect(-3, -7.5, r * 1.3, 6); g.fillRect(-3, 1.5, r * 1.3, 6); g.fillStyle = col; circle(g, r * 1.3 - 3, -4.5, 1.6); circle(g, r * 1.3 - 3, 4.5, 1.6); }
  else if (u.key === 'flame') { g.fillRect(0, -2.6, r * 1.6, 5.2); g.fillStyle = col; circle(g, r * 1.6, 0, 2.2 + Math.sin(time * 20) * 0.6); }
  else if (u.key === 'arc') { g.strokeStyle = col; g.lineWidth = 1.4; for (var k = 0; k < 3; k++) ring(g, 5 + k * 4, 0, 3.2 - k * 0.5); }
  else { g.fillRect(0, -3.2, r * 1.8, 2.4); g.fillRect(0, 0.8, r * 1.8, 2.4); }
  g.fillStyle = '#4a5666'; ngon(g, 0, 0, r * 0.75, 6, 0); g.fill();
  g.fillStyle = col; circle(g, 0, 0, r * 0.3);
  g.restore();
}

/* the Weather Machine: a mast with a turning dish and a slow pulse; violet when it calls storms */
function drawMast(g, u) {
  var c = u.storm ? '#d8b8ff' : '#7fe1ff';
  g.save(); g.translate(u.x, u.y); g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.3)'; circle(g, 3, 4, 13);
  g.strokeStyle = c; g.globalAlpha = 0.25 + 0.2 * Math.sin(time * 3); g.lineWidth = 1.5; ring(g, 0, 0, 18 + 3 * Math.sin(time * 3)); g.globalAlpha = 1;
  g.fillStyle = '#2a323c'; ngon(g, 0, 0, 12, 4, 0.785); g.fill();
  g.fillStyle = '#4a5666'; g.fillRect(-2.5, -22, 5, 22);
  g.save(); g.translate(0, -22); g.rotate(time * 1.5); g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 7, -0.9, 0.9); g.stroke(); g.restore();
  g.fillStyle = c; circle(g, 0, -22, 2.5);
  g.restore();
}

/* a Drone Rigger's gun drone: four rotors around a small body, its shadow on the ground below */
function drawDrone(g, u) {
  var r = u.r;
  g.save(); g.translate(u.x, u.y); g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.25)'; circle(g, 5, 9, r);
  g.translate(0, -4);
  g.rotate(u.a);
  g.strokeStyle = '#3a4250'; g.lineWidth = 1.6;
  for (var i = 0; i < 4; i++) {
    var a = 0.785 + i * 1.571, x = Math.cos(a) * r * 1.3, y = Math.sin(a) * r * 1.3;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke();
    g.strokeStyle = 'rgba(200,215,235,0.55)'; ring(g, x, y, r * 0.55 + Math.sin(time * 40 + i) * 0.5); g.strokeStyle = '#3a4250';
  }
  if (u.carry) { g.fillStyle = (D.ITEMS[u.carry.k] || {}).color || '#ffffff'; g.fillRect(-3.5, -3.5, 7, 7); }      /* a drop it is bringing back */
  g.fillStyle = '#11161c'; g.fillRect(0, -1, r * 1.5, 2);
  g.fillStyle = '#5a6678'; circle(g, 0, 0, r * 0.7);
  g.fillStyle = u.dtype === 'energy' ? '#8fe9ff' : '#8fa8ff'; circle(g, 0, 0, r * 0.32);
  g.restore();
}

/* the Colonial Guard: garrison soldiers in olive with an amber helmet stripe, a dashed amber ring and a chevron over them,
   so they read apart from the squad. The gunner carries a heavy gun, the medic a white cross. */
var GUARD = '#ffb347', MILITIA = '#9be37a';      /* the Colonial Guard's amber, the local militia's green */
function drawAlly(g, u) {
  var r = u.r, k = u.key;
  if (u.call === 'militia') return drawMilitia(g, u);
  g.save(); g.translate(u.x, u.y);
  if (cheering) g.translate(0, -Math.abs(Math.sin(time * 7 + u.id * 1.3)) * 3);
  g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(2, 3, r, r * 0.8, 0, 0, 6.2832); g.fill();
  g.strokeStyle = GUARD; g.globalAlpha = 0.6; g.lineWidth = 1.3; g.setLineDash([3, 3]); ring(g, 0, 0, r + 4.5); g.setLineDash([]); g.globalAlpha = 1;
  g.strokeStyle = GUARD; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-4, -r - 13); g.lineTo(0, -r - 9.5); g.lineTo(4, -r - 13); g.stroke();
  g.rotate(u.a);
  if (k === 'gunner') { g.fillStyle = '#14160f'; g.fillRect(r * 0.2, r * 0.12, r * 1.8, 3.8); g.fillStyle = '#3a3c2a'; g.fillRect(r * 0.45, r * 0.02, r * 0.55, 5.6); }
  else { g.fillStyle = '#1a1c18'; g.fillRect(r * 0.3, r * 0.3, r * 1.45, 2.2); }
  g.fillStyle = k === 'gunner' ? '#4a4c34' : '#5a5c3e'; g.beginPath(); g.ellipse(0, 0, r * (k === 'gunner' ? 0.8 : 0.72), r, 0, 0, 6.2832); g.fill();
  g.fillStyle = '#7a7650'; circle(g, -1, -r * 0.74, r * 0.4); circle(g, -1, r * 0.74, r * 0.4);
  g.fillStyle = '#6b6a48'; circle(g, 0.5, 0, r * 0.52);
  g.fillStyle = GUARD; g.fillRect(-r * 0.45, -1.1, r * 0.95, 2.2);
  if (k === 'medic') { g.fillStyle = '#ffffff'; g.fillRect(-r * 0.75, -1.2, r * 0.5, 2.4); g.fillRect(-r * 0.62, -r * 0.25, 2.4, r * 0.5); }
  g.restore();
}

/* a militia fighter: dust-brown work clothes and a green ring, a long rifle on the hunter, no chevron: not Fleet, not the Guard */
function drawMilitia(g, u) {
  var r = u.r, hunt = u.key === 'hunter';
  g.save(); g.translate(u.x, u.y);
  if (cheering) g.translate(0, -Math.abs(Math.sin(time * 7 + u.id * 1.3)) * 3);
  g.scale(vs, vs);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(2, 3, r, r * 0.8, 0, 0, 6.2832); g.fill();
  g.strokeStyle = MILITIA; g.globalAlpha = 0.6; g.lineWidth = 1.3; g.setLineDash([2, 3]); ring(g, 0, 0, r + 4.5); g.setLineDash([]); g.globalAlpha = 1;
  g.fillStyle = MILITIA; circle(g, 0, -r - 10, 2.2);
  g.rotate(u.a);
  g.fillStyle = '#1c1a16'; g.fillRect(r * 0.3, r * 0.3, r * (hunt ? 2.1 : 1.4), 2.2);
  g.fillStyle = '#6e5b40'; g.beginPath(); g.ellipse(0, 0, r * 0.72, r, 0, 0, 6.2832); g.fill();
  g.fillStyle = '#8a7656'; circle(g, -1, -r * 0.74, r * 0.38); circle(g, -1, r * 0.74, r * 0.38);
  g.fillStyle = hunt ? '#4f5a3a' : '#a08a62'; circle(g, 0.5, 0, r * 0.5);
  g.restore();
}

function legs(g, r, n, t, col) {
  g.strokeStyle = col; g.lineWidth = Math.max(1, r * 0.16);
  for (var i = 0; i < n; i++) {
    var x = (i / (n - 1) - 0.5) * r * 1.3, sw = Math.sin(t + i * 2.1) * r * 0.3;
    g.beginPath(); g.moveTo(x, -r * 0.4); g.lineTo(x + sw, -r * 1.25); g.moveTo(x, r * 0.4); g.lineTo(x - sw, r * 1.25); g.stroke();
  }
}

function drawEnemy(g, u, b) {
  var r = u.r, k = u.key, t = time * (u.moving ? 14 : 3) + u.id, i;
  g.save(); g.translate(u.x, u.y);
  if (u.kind !== 'struct') g.scale(vs, vs);
  if (u.idle) g.globalAlpha = 0.82;
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(2, 3, r, r * 0.8, 0, 0, 6.2832); g.fill();
  g.save(); g.rotate(u.a);
  switch (b.faction) {
    case 'brood':
      if (k === 'hive') {
        g.rotate(-u.a);
        for (i = 0; i < 7; i++) { var ha = i * 0.9 + u.id; g.fillStyle = ['#5a2f4a', '#6b3a58', '#4a2540'][i % 3]; circle(g, Math.cos(ha) * r * 0.45, Math.sin(ha) * r * 0.45, r * 0.62); }
        g.fillStyle = '#1a0d16'; circle(g, 0, 0, r * 0.38); circle(g, r * 0.5, -r * 0.3, r * 0.16); circle(g, -r * 0.45, r * 0.4, r * 0.18);
        g.fillStyle = 'rgba(231,192,74,' + (0.35 + 0.3 * Math.sin(time * 3 + u.id)) + ')'; circle(g, 0, 0, r * 0.26);
      } else if (k === 'lurker') {      /* a long low body, a ridge of quills down its back, one long quill to throw */
        legs(g, r, 3, t, '#4a2540');
        g.fillStyle = '#5a3a50'; g.beginPath(); g.ellipse(0, 0, r * 1.25, r * 0.55, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#e7c04a'; g.lineWidth = 1.3;
        for (i = 0; i < 5; i++) { var qx = -r * 0.8 + i * r * 0.35; g.beginPath(); g.moveTo(qx, -r * 0.2); g.lineTo(qx - r * 0.45, -r * 0.75); g.moveTo(qx, r * 0.2); g.lineTo(qx - r * 0.45, r * 0.75); g.stroke(); }
        g.lineWidth = 2; g.beginPath(); g.moveTo(r * 0.6, 0); g.lineTo(r * 2, 0); g.stroke();
        g.fillStyle = '#b6e84a'; circle(g, r * 0.85, -r * 0.18, r * 0.14); circle(g, r * 0.85, r * 0.18, r * 0.14);
      } else if (k === 'mutagen') {      /* a swollen sac that pulses with the Change */
        legs(g, r, 3, t, '#4a2540');
        var mp = 1 + 0.1 * Math.sin(time * 5 + u.id);
        g.fillStyle = '#5a2a6a'; g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.8, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#c86ae8'; g.lineWidth = 1.2;
        for (i = 0; i < 3; i++) { var va = i * 2.1 + time; g.beginPath(); g.moveTo(-r * 0.2, 0); g.lineTo(Math.cos(va) * r * 0.95, Math.sin(va) * r * 0.75); g.stroke(); }
        g.fillStyle = '#c86ae8'; circle(g, -r * 0.2, 0, r * 0.45 * mp); g.fillStyle = '#e7c04a'; circle(g, -r * 0.2, 0, r * 0.18);
      } else if (k === 'bloater') {
        legs(g, r, 3, t, '#5a2f4a');
        var pr = r * (1 + 0.08 * Math.sin(time * 9 + u.id));
        g.fillStyle = '#9aa83a'; circle(g, 0, 0, pr); g.fillStyle = '#d4e04a'; circle(g, -r * 0.2, -r * 0.2, pr * 0.5);
        g.fillStyle = '#6b3a58'; circle(g, r * 0.8, 0, r * 0.35);
      } else {
        var big = k === 'brute' || k === 'matriarch';
        legs(g, r, big ? 4 : 3, t, '#4a2540');
        g.fillStyle = k === 'spitter' ? '#7a4a6a' : (k === 'tunneler' ? '#5a3a2a' : '#8c3a70');
        g.beginPath(); g.ellipse(0, 0, r * 1.05, r * 0.72, 0, 0, 6.2832); g.fill();
        g.fillStyle = '#b04a8c'; g.beginPath(); g.ellipse(-r * 0.15, 0, r * 0.6, r * 0.42, 0, 0, 6.2832); g.fill();
        if (k === 'spitter') { g.fillStyle = '#b6e84a'; circle(g, -r * 0.5, 0, r * 0.45); }
        if (big) { g.strokeStyle = '#e7c04a'; g.lineWidth = 2; for (i = -1; i <= 1; i++) { g.beginPath(); g.arc(i * r * 0.35, 0, r * 0.6, -1.1, 1.1); g.stroke(); } }
        g.strokeStyle = '#e7c04a'; g.lineWidth = Math.max(1.2, r * 0.14);
        g.beginPath(); g.moveTo(r * 0.8, -r * 0.3); g.lineTo(r * 1.35, -r * 0.12); g.moveTo(r * 0.8, r * 0.3); g.lineTo(r * 1.35, r * 0.12); g.stroke();
        if (k === 'matriarch') { g.fillStyle = '#e7c04a'; for (i = 0; i < 5; i++) { var ca = -1.2 + i * 0.6; poly(g, [Math.cos(ca) * r * -0.9, Math.sin(ca) * r * 0.7, Math.cos(ca) * r * -1.35, Math.sin(ca) * r * 1.0, Math.cos(ca + 0.25) * r * -0.9, Math.sin(ca + 0.25) * r * 0.7]); g.fill(); } }
      }
      break;
    case 'choir':
      if (k === 'fabricator') {
        g.rotate(-u.a);
        g.fillStyle = '#3a3d42'; ngon(g, 0, 0, r, 6, 0.52); g.fill();
        g.fillStyle = '#5a4030'; ngon(g, 0, 0, r * 0.72, 6, 0.52); g.fill();
        g.strokeStyle = '#c4703a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(time * 1.4) * r * 0.8, Math.sin(time * 1.4) * r * 0.8); g.stroke();
        g.fillStyle = Math.sin(time * 6) > 0 ? '#ff4a3a' : '#7a1a14'; circle(g, 0, 0, r * 0.2);
      } else if (k === 'welder') {      /* a small hex frame with a white-hot torch arm */
        g.fillStyle = '#5a5e66'; ngon(g, 0, 0, r, 6, 0.52); g.fill();
        g.fillStyle = '#3a3d42'; ngon(g, 0, 0, r * 0.6, 6, 0.52); g.fill();
        g.strokeStyle = '#8a8f96'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(r * 0.3, 0); g.lineTo(r * 1.1, -r * 0.35); g.lineTo(r * 1.55, -r * 0.1); g.stroke();
        g.fillStyle = Math.sin(time * 30 + u.id) > -0.3 ? '#e8f6ff' : '#7fd0ff'; circle(g, r * 1.6, -r * 0.08, 1.8 + Math.random() * 0.8);
        g.fillStyle = '#7fd0ff'; circle(g, 0, 0, r * 0.25);
      } else if (k === 'roller') {
        g.fillStyle = '#5a5e66'; circle(g, 0, 0, r); g.strokeStyle = '#2a2c30'; g.lineWidth = 2;
        for (i = 0; i < 3; i++) { var sa = time * 12 + i * 2.094; g.beginPath(); g.moveTo(-Math.cos(sa) * r, -Math.sin(sa) * r); g.lineTo(Math.cos(sa) * r, Math.sin(sa) * r); g.stroke(); }
        g.fillStyle = Math.sin(time * 16 + u.id) > 0 ? '#ff4a3a' : '#5a1410'; circle(g, 0, 0, r * 0.4);
      } else if (k === 'refit') {      /* a hex frame with turning tool arms */
        g.fillStyle = '#44484e'; ngon(g, 0, 0, r, 6, 0.52); g.fill();
        g.strokeStyle = '#ffb347'; g.lineWidth = 2.2;
        for (i = 0; i < 3; i++) { var ra = time * 2 + i * 2.094; g.beginPath(); g.moveTo(Math.cos(ra) * r * 0.3, Math.sin(ra) * r * 0.3); g.lineTo(Math.cos(ra) * r * 1.25, Math.sin(ra) * r * 1.25); g.stroke(); }
        g.fillStyle = '#ffb347'; circle(g, 0, 0, r * 0.3);
      } else if (k === 'mortar') {
        g.fillStyle = '#44484e'; ngon(g, 0, 0, r, 8, 0.39); g.fill();
        g.fillStyle = '#1c1e22'; g.fillRect(-2, -r * 0.4, r * 1.3, r * 0.8); g.fillStyle = '#c4703a'; circle(g, 0, 0, r * 0.35);
      } else {
        var cb = k === 'bulwark' || k === 'colossus';
        g.fillStyle = '#1c1e22'; g.fillRect(r * 0.2, -1.6, r * (k === 'longshot' ? 2.6 : 1.5), cb ? 5 : 3);
        if (cb) { g.fillStyle = '#2c2f34'; g.fillRect(-r * 0.6, -r * 1.2, r * 1.2, r * 0.5); g.fillRect(-r * 0.6, r * 0.7, r * 1.2, r * 0.5); }
        g.fillStyle = cb ? '#6a5040' : '#70757c'; g.fillRect(-r * 0.8, -r * 0.75, r * 1.55, r * 1.5);
        g.fillStyle = '#c4703a'; g.fillRect(-r * 0.8, -r * 0.75, r * 0.4, r * 1.5);
        g.fillStyle = '#ff4a3a'; circle(g, r * 0.35, 0, Math.max(1.6, r * 0.22));
        if (k === 'colossus') { g.fillStyle = '#3a3d42'; ngon(g, -r * 0.1, 0, r * 0.5, 6, time); g.fill(); g.fillStyle = '#ffb347'; circle(g, -r * 0.1, 0, r * 0.2); }
      }
      break;
    case 'severed':
      if (k === 'bunker') {
        g.rotate(-u.a);
        g.fillStyle = '#9a8a62'; for (i = 0; i < 12; i++) { var ba = i / 12 * 6.2832; g.beginPath(); g.ellipse(Math.cos(ba) * r * 0.85, Math.sin(ba) * r * 0.85, r * 0.26, r * 0.18, ba + 1.57, 0, 6.2832); g.fill(); }
        g.fillStyle = '#4a4a34'; g.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2); g.fillStyle = '#5c5c40'; g.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 0.25);
        g.fillStyle = '#d9463a'; g.fillRect(-r * 0.12, -r * 0.3, r * 0.24, r * 0.6);
      } else if (k === 'saboteur') {      /* a crouched runner with a satchel charge on its back and a blinking light */
        g.fillStyle = '#4a4a34'; g.beginPath(); g.ellipse(0, 0, r * 0.65, r * 0.9, 0, 0, 6.2832); g.fill();
        g.fillStyle = '#6b5a3a'; g.fillRect(-r * 1.15, -r * 0.55, r * 0.75, r * 1.1);
        g.strokeStyle = '#2a2a1c'; g.lineWidth = 1; g.strokeRect(-r * 1.15, -r * 0.55, r * 0.75, r * 1.1);
        g.fillStyle = Math.sin(time * 12 + u.id) > 0 ? '#ff3a2a' : '#5a1410'; circle(g, -r * 0.78, 0, r * 0.18);
        g.fillStyle = '#b53a2e'; circle(g, r * 0.15, 0, r * 0.42);
      } else if (k === 'technical' || k === 'crawler') {
        var tk = k === 'crawler';
        g.fillStyle = '#1c1e1a'; g.fillRect(-r * 1.0, -r * 0.85, r * 2.0, r * 0.3); g.fillRect(-r * 1.0, r * 0.55, r * 2.0, r * 0.3);
        g.fillStyle = tk ? '#55583a' : '#6b6a3f'; g.fillRect(-r * 0.95, -r * 0.6, r * 1.9, r * 1.2);
        g.fillStyle = '#d9463a'; g.fillRect(-r * 0.95, -r * 0.6, r * 0.25, r * 1.2);
        g.fillStyle = '#3a3c2a'; circle(g, tk ? 0 : -r * 0.2, 0, r * (tk ? 0.5 : 0.35));
        g.fillStyle = '#14160f'; g.fillRect(0, -(tk ? 3 : 1.5), r * (tk ? 1.6 : 1.3), tk ? 6 : 3);
        if (!tk) { g.fillStyle = '#2a3038'; g.fillRect(r * 0.45, -r * 0.45, r * 0.4, r * 0.9); }
      } else {
        g.fillStyle = '#14160f'; g.fillRect(r * 0.3, r * 0.3, r * (k === 'rocketeer' ? 1.6 : 1.5), k === 'rocketeer' ? 4 : (k === 'gunner' ? 3.4 : 2));
        g.fillStyle = '#4a4a34'; g.beginPath(); g.ellipse(0, 0, r * 0.72, r, 0, 0, 6.2832); g.fill();
        g.fillStyle = '#6b6a3f'; circle(g, -1, -r * 0.74, r * 0.4); circle(g, -1, r * 0.74, r * 0.4);
        if (k === 'armorer') { g.fillStyle = '#8a7a52'; g.fillRect(-r * 1.15, -r * 0.5, r * 0.5, r); }      /* a pack of plate */
        g.fillStyle = k === 'sawbones' ? '#e8e2d2' : k === 'armorer' ? '#c98a3a' : '#b53a2e'; circle(g, 0, 0, r * 0.5);
        if (k === 'armorer') { g.fillStyle = '#3a3c2a'; g.fillRect(-r * 0.22, -r * 0.22, r * 0.44, r * 0.44); }
        if (k === 'sawbones') { g.fillStyle = '#d9463a'; g.fillRect(-r * 0.32, -1.1, r * 0.64, 2.2); g.fillRect(-1.1, -r * 0.32, 2.2, r * 0.64); }
      }
      break;
    case 'veiled': {
      g.rotate(-u.a);
      var pulse = 0.7 + 0.3 * Math.sin(time * 5 + u.id);
      g.shadowColor = '#5ad0e0'; g.shadowBlur = 10;
      if (k === 'rift') {
        for (i = 0; i < 4; i++) { g.strokeStyle = i % 2 ? '#b07af0' : '#5ad0e0'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * (0.3 + i * 0.22), time * (i % 2 ? 2 : -2.6) + i, time * (i % 2 ? 2 : -2.6) + i + 4); g.stroke(); }
        g.fillStyle = '#0a0612'; circle(g, 0, 0, r * 0.26);
      } else if (k === 'eidolon') {
        g.fillStyle = '#e8fbff'; g.beginPath(); for (i = 0; i < 12; i++) { var ea = i / 12 * 6.2832 + time * 0.6, er = i % 2 ? r * 0.5 : r; if (i) g.lineTo(Math.cos(ea) * er, Math.sin(ea) * er); else g.moveTo(Math.cos(ea) * er, Math.sin(ea) * er); } g.closePath(); g.fill();
        g.strokeStyle = '#b07af0'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, r * 1.25, r * 0.5, time, 0, 6.2832); g.stroke(); g.beginPath(); g.ellipse(0, 0, r * 1.25, r * 0.5, -time * 1.3, 0, 6.2832); g.stroke();
        g.fillStyle = '#5a2aa0'; circle(g, 0, 0, r * 0.28);
      } else if (k === 'shaper') {      /* a bright core with three motes in orbit */
        g.fillStyle = '#e8fbff'; circle(g, 0, 0, r * 0.45 * pulse);
        g.strokeStyle = '#b07af0'; g.lineWidth = 1.2; ring(g, 0, 0, r * 0.95);
        for (i = 0; i < 3; i++) { var oa = time * 2.4 + i * 2.094; g.fillStyle = i % 2 ? '#b07af0' : '#5ad0e0'; circle(g, Math.cos(oa) * r * 0.95, Math.sin(oa) * r * 0.95, r * 0.25); }
      } else if (k === 'warden') {
        g.fillStyle = '#3a7a90'; ngon(g, 0, 0, r, 6, time * 0.5); g.fill(); g.fillStyle = '#c8f6ff'; ngon(g, 0, 0, r * 0.5, 6, -time); g.fill();
      } else if (k === 'phantom') {
        g.globalAlpha *= 0.65; g.fillStyle = '#b07af0'; g.beginPath(); g.arc(0, 0, r, u.a + 0.8, u.a + 5.5); g.arc(Math.cos(u.a) * r * 0.5, Math.sin(u.a) * r * 0.5, r * 0.7, u.a + 4.6, u.a + 1.7, true); g.fill();
      } else if (k === 'mirage') {      /* a shard trailed by its own afterimages */
        var ma = g.globalAlpha, mb = u.a + 3.1416;
        for (i = 2; i >= 0; i--) {
          var mx = Math.cos(mb) * r * 0.9 * i + Math.sin(time * 7 + i) * 1.5, my = Math.sin(mb) * r * 0.9 * i;
          g.globalAlpha = ma * (i ? 0.35 / i : 1); g.fillStyle = i ? '#8fe9ff' : '#e8fbff';
          poly(g, [mx, my - r * 1.1, mx + r * 0.6, my, mx, my + r * 1.1, mx - r * 0.6, my]); g.fill();
        }
        g.globalAlpha = ma; g.fillStyle = '#b07af0'; circle(g, 0, 0, r * 0.3 * pulse);
      } else if (k === 'caller') {
        g.strokeStyle = '#b07af0'; g.lineWidth = 2; ring(g, 0, 0, r * (1 + 0.15 * pulse)); g.fillStyle = '#e8fbff'; circle(g, 0, 0, r * 0.55 * pulse);
      } else {
        var ly = k === 'lancer' ? 1.5 : 1.15;
        g.fillStyle = k === 'lancer' ? '#8fe9ff' : '#c8f6ff'; poly(g, [0, -r * ly, r * 0.7, 0, 0, r * ly, -r * 0.7, 0]); g.fill();
        g.fillStyle = '#5a8cff'; circle(g, 0, 0, r * 0.3 * pulse);
      }
      g.shadowBlur = 0;
      break;
    }
    case 'bloom': {      /* the Overgrowth: vine, bark and thorn in greens, its blossoms pink */
      var bp = 0.5 + 0.5 * Math.sin(time * 3 + u.id);
      if (k === 'heart') {      /* the Heart Tree from above: a canopy round a trunk with a pink heart that beats */
        g.rotate(-u.a);
        for (i = 0; i < 9; i++) { var ca2 = i * 0.698 + u.id * 0.3; g.fillStyle = ['#3e7a2c', '#4f9a3a', '#2e5e22'][i % 3]; circle(g, Math.cos(ca2) * r * 0.62, Math.sin(ca2) * r * 0.62, r * 0.46); }
        g.fillStyle = '#5a3a22'; circle(g, 0, 0, r * 0.44);
        g.strokeStyle = '#3a2614'; g.lineWidth = 1.5; for (i = 1; i <= 3; i++) ring(g, 0, 0, r * 0.11 * i);
        g.fillStyle = 'rgba(242,160,208,' + (0.55 + 0.4 * bp) + ')'; circle(g, 0, 0, r * (0.12 + 0.05 * bp));
        g.fillStyle = '#f2a0d0'; for (i = 0; i < 5; i++) { var fa2 = i * 1.257 + 0.4; circle(g, Math.cos(fa2) * r * 0.92, Math.sin(fa2) * r * 0.92, r * 0.08); }
      } else if (k === 'elder') {      /* the Elder Bough: a walking tree, root legs, branches in blossom, two pink eyes */
        legs(g, r * 0.75, 4, t * 0.5, '#4a2e18');
        g.strokeStyle = '#5a3a22'; g.lineWidth = r * 0.14;
        for (i = 0; i < 5; i++) { var bb = 3.1416 - 1.3 + i * 0.65 + Math.sin(time * 1.3 + i) * 0.06; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(bb) * r * 1.25, Math.sin(bb) * r * 1.25); g.stroke(); }
        for (i = 0; i < 5; i++) { var bc = 3.1416 - 1.3 + i * 0.65; g.fillStyle = i % 2 ? '#3e7a2c' : '#4f9a3a'; circle(g, Math.cos(bc) * r * 1.2, Math.sin(bc) * r * 1.2, r * 0.32); g.fillStyle = '#f2a0d0'; circle(g, Math.cos(bc) * r * 1.3, Math.sin(bc) * r * 1.3, r * 0.1); }
        g.fillStyle = '#6a4428'; g.beginPath(); g.ellipse(0, 0, r * 0.85, r * 0.7, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#3a2614'; g.lineWidth = 2; for (i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-r * 0.6, i * r * 0.2); g.quadraticCurveTo(0, i * r * 0.26, r * 0.6, i * r * 0.2); g.stroke(); }
        g.fillStyle = '#2e5e22'; circle(g, -r * 0.3, -r * 0.35, r * 0.18); circle(g, -r * 0.45, r * 0.3, r * 0.15);
        g.fillStyle = 'rgba(242,160,208,' + (0.7 + 0.3 * bp) + ')'; circle(g, r * 0.55, -r * 0.2, r * 0.1); circle(g, r * 0.55, r * 0.2, r * 0.1);
      } else if (k === 'barkhulk') {      /* the Bark Hulk: a wall of bark plates over root legs, moss on its back, two knotted fists */
        legs(g, r, 4, t, '#3a2614');
        g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(0, 0, r * 1.0, r * 0.8, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#3a2614'; g.lineWidth = 2; for (i = -1; i <= 1; i++) { g.beginPath(); g.arc(i * r * 0.35, 0, r * 0.62, -1.15, 1.15); g.stroke(); }
        g.fillStyle = '#4f9a3a'; circle(g, -r * 0.55, -r * 0.2, r * 0.22); circle(g, -r * 0.4, r * 0.35, r * 0.18);
        g.fillStyle = '#6a4428'; circle(g, r * 0.85, -r * 0.5, r * 0.3); circle(g, r * 0.85, r * 0.5, r * 0.3);
      } else if (k === 'tender' || k === 'pollen') {      /* the Sap Tender and the Pollen Heart: flowers, the second big and turning with motes */
        var big2 = k === 'pollen', np2 = big2 ? 8 : 5, spin = big2 ? time * 0.6 : 0;
        g.rotate(-u.a);
        g.fillStyle = '#2e5e22'; for (i = 0; i < 3; i++) { var la2 = i * 2.094 + 0.5; g.beginPath(); g.ellipse(Math.cos(la2) * r * 0.75, Math.sin(la2) * r * 0.75, r * 0.5, r * 0.22, la2, 0, 6.2832); g.fill(); }
        g.fillStyle = big2 ? '#e87ab8' : '#f2a0d0';
        for (i = 0; i < np2; i++) { var pa = spin + i / np2 * 6.2832; g.beginPath(); g.ellipse(Math.cos(pa) * r * 0.5, Math.sin(pa) * r * 0.5, r * 0.45, r * 0.24, pa, 0, 6.2832); g.fill(); }
        g.fillStyle = '#e8b040'; circle(g, 0, 0, r * (0.3 + 0.06 * bp));
        if (big2) for (i = 0; i < 4; i++) { var ma2 = -time * 1.8 + i * 1.571; g.fillStyle = 'rgba(255,230,140,0.85)'; circle(g, Math.cos(ma2) * r * 1.2, Math.sin(ma2) * r * 1.2, 1.6); }
      } else if (k === 'strangler') {      /* the Root Strangler: a knot of roots that writhe */
        g.strokeStyle = '#5a3a22'; g.lineWidth = Math.max(1.6, r * 0.2);
        for (i = 0; i < 5; i++) { var ra2 = i * 1.257 + u.id, wv = Math.sin(time * 4 + i) * 0.5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(ra2 + wv) * r * 0.8, Math.sin(ra2 + wv) * r * 0.8, Math.cos(ra2) * r * 1.35, Math.sin(ra2) * r * 1.35); g.stroke(); }
        g.fillStyle = '#3e2a18'; circle(g, 0, 0, r * 0.55); g.fillStyle = '#4f9a3a'; circle(g, -r * 0.15, -r * 0.15, r * 0.22);
      } else if (k === 'seedpod') {      /* the Seed Pod: a swollen husk that splits with acid */
        legs(g, r, 3, t, '#2e5e22');
        var sp2 = r * (1 + 0.08 * Math.sin(time * 9 + u.id));
        g.fillStyle = '#8aa83a'; g.beginPath(); g.ellipse(0, 0, sp2 * 1.05, sp2 * 0.8, 0, 0, 6.2832); g.fill();
        g.strokeStyle = '#5a7a22'; g.lineWidth = 1.4; for (i = -1; i <= 1; i++) { g.beginPath(); g.ellipse(0, i * sp2 * 0.25, sp2 * 0.95, sp2 * 0.2, 0, 0, 6.2832); g.stroke(); }
        g.fillStyle = '#d4e04a'; circle(g, sp2 * 0.75, 0, sp2 * 0.25);
      } else {      /* the Creeper and the Thornspitter: a bulb on vine legs, a pink bud or a thorn barrel at the front */
        var th = k === 'thorn';
        legs(g, r, 3, t, '#2e5e22');
        g.fillStyle = th ? '#3e7a2c' : '#4f9a3a'; g.beginPath(); g.ellipse(0, 0, r * 0.95, r * 0.75, 0, 0, 6.2832); g.fill();
        g.fillStyle = '#7ac84a'; g.beginPath(); g.ellipse(-r * 0.2, 0, r * 0.5, r * 0.35, 0, 0, 6.2832); g.fill();
        if (th) { g.fillStyle = '#c8d870'; poly(g, [r * 0.5, -r * 0.28, r * 1.7, 0, r * 0.5, r * 0.28]); g.fill(); g.fillStyle = '#e8b040'; circle(g, r * 0.5, 0, r * 0.18); }
        else { g.fillStyle = '#f2a0d0'; circle(g, r * 0.75, 0, r * 0.3); g.fillStyle = '#c8507a'; circle(g, r * 0.85, 0, r * 0.12); }
      }
      break;
    }
    case 'ashen': {      /* the Ashen Legion: soot-black iron plate lit by embers */
      var ep = 0.6 + 0.4 * Math.sin(time * 6 + u.id);
      if (k === 'forge') {      /* the War Forge: an iron block with a furnace mouth and its chimneys */
        g.rotate(-u.a);
        g.fillStyle = '#3a2e2a'; g.fillRect(-r, -r * 0.85, r * 2, r * 1.7);
        g.fillStyle = '#2a201c'; g.fillRect(-r * 0.75, -r * 0.6, r * 1.5, r * 1.2);
        g.fillStyle = '#5a4a40'; for (i = 0; i < 4; i++) circle(g, (i % 2 ? 1 : -1) * r * 0.85, (i < 2 ? -1 : 1) * r * 0.7, r * 0.09);
        g.fillStyle = 'rgba(255,106,42,' + (0.6 + 0.4 * ep) + ')'; g.fillRect(-r * 0.4, -r * 0.2, r * 0.8, r * 0.5);
        g.fillStyle = '#ffd27a'; g.fillRect(-r * 0.25, -r * 0.05, r * 0.5, r * 0.2);
        g.fillStyle = '#1a1412'; circle(g, -r * 0.55, -r * 0.55, r * 0.2); circle(g, r * 0.55, -r * 0.55, r * 0.2);
        g.fillStyle = 'rgba(255,176,58,' + (0.3 * ep) + ')'; circle(g, -r * 0.55, -r * 0.55, r * 0.12); circle(g, r * 0.55, -r * 0.55, r * 0.12);
      } else if (k === 'titan') {      /* the Pyre Titan: great shoulder plates, a molten core, a brazier on each arm */
        g.fillStyle = '#1a1412'; g.fillRect(-r * 0.6, -r * 1.15, r * 1.0, r * 0.4); g.fillRect(-r * 0.6, r * 0.75, r * 1.0, r * 0.4);
        g.fillStyle = '#3a2e2a'; ngon(g, 0, 0, r * 0.9, 8, 0.39); g.fill();
        g.fillStyle = '#5a4a40'; g.beginPath(); g.ellipse(-r * 0.1, -r * 0.75, r * 0.55, r * 0.35, 0, 0, 6.2832); g.fill(); g.beginPath(); g.ellipse(-r * 0.1, r * 0.75, r * 0.55, r * 0.35, 0, 0, 6.2832); g.fill();
        g.strokeStyle = 'rgba(255,140,40,' + (0.5 + 0.5 * ep) + ')'; g.lineWidth = 2;
        for (i = 0; i < 4; i++) { var ca3 = i * 1.571 + 0.4; g.beginPath(); g.moveTo(Math.cos(ca3) * r * 0.2, Math.sin(ca3) * r * 0.2); g.lineTo(Math.cos(ca3 + 0.3) * r * 0.65, Math.sin(ca3 + 0.3) * r * 0.65); g.stroke(); }
        g.fillStyle = '#ff6a2a'; circle(g, 0, 0, r * (0.25 + 0.05 * ep)); g.fillStyle = '#ffd27a'; circle(g, 0, 0, r * 0.12);
        g.fillStyle = '#2a201c'; circle(g, r * 0.55, -r * 0.95, r * 0.22); circle(g, r * 0.55, r * 0.95, r * 0.22);
        g.fillStyle = 'rgba(255,176,58,' + (0.6 + 0.4 * ep) + ')'; circle(g, r * 0.6, -r * 0.95, r * 0.14); circle(g, r * 0.6, r * 0.95, r * 0.14);
        g.fillStyle = '#ffb03a'; g.fillRect(r * 0.55, -r * 0.12, r * 0.3, r * 0.24);
      } else if (k === 'pyre') {      /* the Pyre Mortar: a squat iron base, a wide barrel, a glowing mouth */
        g.fillStyle = '#3a2e2a'; ngon(g, 0, 0, r, 8, 0.39); g.fill();
        g.fillStyle = '#1a1412'; g.fillRect(-2, -r * 0.42, r * 1.35, r * 0.84);
        g.fillStyle = 'rgba(255,106,42,' + ep + ')'; circle(g, r * 1.3, 0, r * 0.3);
        g.fillStyle = '#b8442a'; circle(g, 0, 0, r * 0.32);
      } else if (k === 'shieldbearer') {      /* the Shieldbearer: a tower shield in front with an ember seam */
        g.fillStyle = '#3a2e2a'; g.beginPath(); g.ellipse(-r * 0.2, 0, r * 0.65, r * 0.85, 0, 0, 6.2832); g.fill();
        g.fillStyle = '#2a201c'; circle(g, -r * 0.2, 0, r * 0.42); g.fillStyle = '#ffb03a'; g.fillRect(-r * 0.05, -r * 0.18, r * 0.12, r * 0.36);
        g.strokeStyle = '#6a5a4e'; g.lineWidth = r * 0.32; g.beginPath(); g.arc(0, 0, r * 0.85, -1.15, 1.15); g.stroke();
        g.strokeStyle = 'rgba(255,176,58,' + (0.5 + 0.4 * ep) + ')'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, r * 0.85, -0.9, 0.9); g.stroke();
      } else if (k === 'priest' || k === 'herald') {      /* the Pyre Priest swings a censer; the Forge Herald carries a burning standard */
        var hr = k === 'herald';
        if (hr) { g.strokeStyle = '#2a201c'; g.lineWidth = 2; g.beginPath(); g.moveTo(-r * 0.3, r * 0.4); g.lineTo(-r * 1.4, r * 0.9); g.stroke(); g.fillStyle = '#b8442a'; poly(g, [-r * 1.4, r * 0.9, -r * 1.9, r * 0.2, -r * 1.2, r * 0.2]); g.fill(); g.fillStyle = 'rgba(255,176,58,' + ep + ')'; circle(g, -r * 1.5, r * 0.45, r * 0.18); }
        g.fillStyle = hr ? '#3a2e2a' : '#5a1e14'; g.beginPath(); g.ellipse(0, 0, r * 0.8, r * 0.95, 0, 0, 6.2832); g.fill();
        g.fillStyle = hr ? '#5a4a40' : '#2a1410'; circle(g, r * 0.1, 0, r * 0.48);
        g.fillStyle = '#ffb03a'; g.fillRect(r * 0.28, -r * 0.18, r * 0.12, r * 0.36);
        if (!hr) { var sw2 = Math.sin(time * 3 + u.id) * 0.6; g.strokeStyle = '#8a7a6a'; g.lineWidth = 1; g.beginPath(); g.moveTo(r * 0.5, r * 0.5); g.lineTo(r * 0.5 + Math.cos(sw2) * r * 0.8, r * 0.5 + Math.sin(sw2 + 1.2) * r * 0.6); g.stroke(); g.fillStyle = 'rgba(255,140,40,' + ep + ')'; circle(g, r * 0.5 + Math.cos(sw2) * r * 0.8, r * 0.5 + Math.sin(sw2 + 1.2) * r * 0.6, r * 0.2); }
      } else if (k === 'ember') {      /* the Ember Runner: a cinder-black body round a white-hot core */
        legs(g, r, 2, t, '#2a1410');
        g.fillStyle = '#4a2418'; g.beginPath(); g.ellipse(0, 0, r * 0.9, r * 0.7, 0, 0, 6.2832); g.fill();
        g.fillStyle = 'rgba(255,106,42,' + ep + ')'; circle(g, 0, 0, r * 0.5); g.fillStyle = '#ffe6a0'; circle(g, 0, 0, r * 0.22);
        if (u.moving && Math.random() < 0.3 && parts.length < 800) parts.push({ x: u.x, y: u.y, vx: (Math.random() - 0.5) * 30, vy: -20, t: 0, life: 0.3, size: 2.5, c: '#ffb03a', k: 'fire' });
      } else {      /* the Legionary, the Torchbearer and the Ash Hunter: armored soldiers */
        var tb = k === 'torch', hn = k === 'hunter';
        if (tb) { g.fillStyle = '#8a3a1a'; circle(g, -r * 0.8, 0, r * 0.5); g.fillStyle = '#1a1412'; g.fillRect(r * 0.2, r * 0.2, r * 1.5, 3.2); g.fillStyle = 'rgba(255,176,58,' + ep + ')'; circle(g, r * 1.75, r * 0.2 + 1.6, 2); }
        else if (hn) { g.fillStyle = '#1a1614'; g.fillRect(r * 0.2, r * 0.25, r * 2.3, 2.2); g.fillStyle = '#ffb03a'; circle(g, r * 0.9, r * 0.25, 1.3); }
        else { g.fillStyle = '#c8c0b8'; g.fillRect(r * 0.4, r * 0.35, r * 1.3, 2.4); g.fillStyle = '#5a4a40'; g.fillRect(r * 0.3, r * 0.15, r * 0.2, r * 0.6); }
        g.fillStyle = hn ? '#5a5450' : tb ? '#6a2a1a' : '#3a2e2a'; g.beginPath(); g.ellipse(0, 0, r * 0.75, r, 0, 0, 6.2832); g.fill();
        g.fillStyle = hn ? '#6e6864' : '#5a4a40'; circle(g, -1, -r * 0.74, r * 0.42); circle(g, -1, r * 0.74, r * 0.42);
        g.fillStyle = '#2a201c'; circle(g, 0.5, 0, r * 0.52);
        g.fillStyle = hn ? '#ffd27a' : '#ffb03a'; g.fillRect(r * 0.15, -r * 0.3, r * 0.25, r * 0.6);
      }
      break;
    }
  }
  g.restore();
  if (u.shield > 0) { g.strokeStyle = 'rgba(120,225,255,' + (0.3 + 0.5 * u.shield / (u.shieldMax || u.shield)) + ')'; g.lineWidth = 1.6; ring(g, 0, 0, r + 4); }
  if (u.mega) {
    var mga = g.globalAlpha, mac = b.fac.accent, mp = 0.5 + 0.5 * Math.sin(time * 4 + u.id);
    g.shadowColor = mac; g.shadowBlur = 14 + 10 * mp; g.strokeStyle = mac; g.lineWidth = 3;
    g.globalAlpha = mga * (0.55 + 0.35 * mp); ring(g, 0, 0, r + 6);
    g.shadowBlur = 0; g.lineWidth = 2; g.globalAlpha = mga * 0.85; g.setLineDash([10, 7]);
    g.beginPath(); g.arc(0, 0, r + 13, time * 1.4, time * 1.4 + 6.2832); g.stroke(); g.setLineDash([]);
    for (i = 0; i < 6; i++) { var ca = -time * 0.9 + i * 1.0472; g.beginPath(); g.moveTo(Math.cos(ca) * (r + 16), Math.sin(ca) * (r + 16)); g.lineTo(Math.cos(ca + 0.12) * (r + 23), Math.sin(ca + 0.12) * (r + 23)); g.lineTo(Math.cos(ca + 0.24) * (r + 16), Math.sin(ca + 0.24) * (r + 16)); g.stroke(); }
    g.globalAlpha = mga;
  } else if (u.evoN || (u.d && u.d.evoAura && !u.idle)) {
    var ga = g.globalAlpha, acc = b.fac.accent;
    g.strokeStyle = acc; g.lineWidth = 1.5;
    for (i = 0; i < (u.evoN || 0); i++) { g.globalAlpha = ga * 0.85; g.beginPath(); g.arc(0, 0, r + 7 + i * 3.5, time * 2 + i * 2, time * 2 + i * 2 + 4.2); g.stroke(); }
    if (u.d && u.d.evoAura && !u.idle) { g.globalAlpha = ga * (0.18 + 0.1 * Math.sin(time * 3 + u.id)); g.setLineDash([4, 8]); ring(g, 0, 0, u.d.evoAura / vs); g.setLineDash([]); }
    g.globalAlpha = ga;
  }
  if (u.keyT || u.boss || u.mega) {
    g.strokeStyle = u.mega ? b.fac.accent : '#ffd24a'; g.lineWidth = 2; var q = r + (u.mega ? 27 : 9), c2 = u.mega ? 11 : 7;
    g.beginPath();
    g.moveTo(-q, -q + c2); g.lineTo(-q, -q); g.lineTo(-q + c2, -q); g.moveTo(q - c2, -q); g.lineTo(q, -q); g.lineTo(q, -q + c2);
    g.moveTo(q, q - c2); g.lineTo(q, q); g.lineTo(q - c2, q); g.moveTo(-q + c2, q); g.lineTo(-q, q); g.lineTo(-q, q - c2); g.stroke();
  }
  if (u.markT > 0) { g.strokeStyle = '#ff3a5a'; g.lineWidth = 1.5; ring(g, 0, 0, r + 6); g.beginPath(); g.moveTo(-r - 10, 0); g.lineTo(-r - 3, 0); g.moveTo(r + 3, 0); g.lineTo(r + 10, 0); g.moveTo(0, -r - 10); g.lineTo(0, -r - 3); g.moveTo(0, r + 3); g.lineTo(0, r + 10); g.stroke(); }
  if (u.stun > 0) { g.strokeStyle = '#fff27a'; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.beginPath(); g.arc(0, 0, r + 5, time * 6, time * 6 + 5); g.stroke(); g.setLineDash([]); }
  if (u.burnT > 0 && Math.random() < 0.3 && parts.length < 800) parts.push({ x: u.x + (Math.random() - 0.5) * r, y: u.y + (Math.random() - 0.5) * r, vx: 0, vy: -30, t: 0, life: 0.4, size: 4, c: '#ff8a2a', k: 'fire' });
  g.restore();
}

function bars(g, u, b) {
  var ur = u.r * (u.kind === 'struct' ? 1 : vs), w = Math.max(16, ur * 2.2), x = u.x - w / 2, y = u.y - ur - (u.mega ? 30 * vs : 9), f = Math.max(0, u.hp / u.max);
  if (u.side === 1 && f >= 0.999 && !(u.shield > 0 && u.shield < u.shieldMax) && !u.boss && !u.keyT && !u.mega) return;
  if (u.mega) {
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x - 1, y - 1, w + 2, 7);
    g.fillStyle = b ? b.fac.accent : '#e0503a'; g.fillRect(x, y, w * f, 5);
    tagText(g, u.name.toUpperCase(), u.x, y - 6 * ts, b ? b.fac.accent : '#ffd24a');
    if (u.shield > 0) { g.fillStyle = '#7fe1ff'; g.fillRect(x, y - 3, w * Math.min(1, u.shield / (u.shieldMax || u.shield)), 2); }
    return;
  }
  g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x - 1, y - 1, w + 2, 5);
  g.fillStyle = u.side === 0 ? (f > 0.5 ? '#6fd69a' : f > 0.25 ? '#e8c84a' : '#ff5a4a') : '#e0503a';
  g.fillRect(x, y, w * f, 3);
  if (u.shield > 0) { g.fillStyle = '#7fe1ff'; g.fillRect(x, y - 3, w * Math.min(1, u.shield / (u.shieldMax || u.shield)), 2); }
  if (u.life !== undefined && u.side === 0) { g.fillStyle = '#58c7d9'; g.fillRect(x, y + 4, w * Math.max(0, u.life / (u.lifeMax || (u.key === 'sentrypod' ? D.SUPPORT.sentry.life : 20))), 1.5); }
}

function drawPod(g, p, b) {
  if (p.soft) return;      /* a shuttle draws itself as a strike; a beam has no craft */
  var f = Math.min(1, p.t / p.dur);
  if (!p.landed) {
    var sr = 10 + 26 * f;
    g.fillStyle = 'rgba(0,0,0,' + (0.15 + 0.35 * f) + ')'; circle(g, p.x, p.y, sr);
    g.strokeStyle = 'rgba(255,170,80,' + (0.5 + 0.5 * Math.sin(time * 30)) + ')'; g.lineWidth = 2; ring(g, p.x, p.y, 40 - 20 * f);
    var e = (1 - f), sc = 1 + e * e * 7, px = p.x + e * 260, py = p.y - e * 620;
    for (var i = 1; i <= 7; i++) { g.fillStyle = 'rgba(255,' + (140 + i * 12) + ',60,' + (0.5 - i * 0.06) + ')'; circle(g, px + i * 9 * sc * 0.38, py - i * 22 * sc * 0.38, 14 * sc * (1 - i * 0.09)); }
    g.fillStyle = '#fff3d0'; circle(g, px, py, 10 * sc);
    g.fillStyle = '#39424f'; ngon(g, px, py, 13 * sc, 6, 0.52); g.fill();
    return;
  }
  if (p.turret) return;
  g.save(); g.translate(p.x, p.y);
  g.fillStyle = '#2a323c';
  for (var k = 0; k < 6; k++) { var a = k / 6 * 6.2832 + 0.52; poly(g, [Math.cos(a - 0.4) * 13, Math.sin(a - 0.4) * 13, Math.cos(a) * 27, Math.sin(a) * 27, Math.cos(a + 0.4) * 13, Math.sin(a + 0.4) * 13]); g.fill(); }
  g.fillStyle = '#4a5666'; ngon(g, 0, 0, 15, 6, 0.52); g.fill();
  g.fillStyle = '#1a2028'; ngon(g, 0, 0, 9, 6, 0.52); g.fill();
  g.fillStyle = p.kind === 'supply' ? '#6fd69a' : '#ffb347'; circle(g, 0, 0, 3.4 + Math.sin(time * 4) * 0.8);
  g.restore();
}

/* ------------------------------------------------------------------ frame */
function updateCam(b, ui, dt) {
  if (zoom) {
    zoom.t += dt;
    var zk = Math.min(1, zoom.t / zoom.dur), ze = zk * zk * (3 - 2 * zk);
    cam.s = zoom.s0 + (zoom.s1 - zoom.s0) * ze; cam.vw = cw / cam.s; cam.vh = ch / cam.s;
    if (zk >= 1) zoom = null;
    clampCam();
  }
  if (!R.canPan()) return;
  if (cam.free > 0) { cam.free -= dt; return; }
  if (b.phase === 'deploy' || !b.alive0) return;
  var lx = b.cx, ly = b.cy;
  if (look) { look.t -= dt; if (look.t > 0) { lx = look.x; ly = look.y; } else look = null; }      /* new ground: show it, then back to the squad */
  var tx = lx - cam.vw / 2, ty = ly - cam.vh / 2, k = Math.min(1, dt * 2.5);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  clampCam();
}

/* a won zone: flares go up from the squad and burst over the field */
var cheerB = null, cheerT = 0, cheering = false;
function cheer(b, dt) {
  if (cheerB !== b) { cheerB = b; cheerT = 0.3; }
  cheerT -= dt;
  if (cheerT > 0 || parts.length > 650) return;
  cheerT = 0.2 + Math.random() * 0.25;
  var sq = b.units.filter(function (q) { return q.alive && q.kind === 'trooper'; });
  if (!sq.length) return;
  var u = sq[Math.floor(Math.random() * sq.length)];
  parts.push({ x: u.x, y: u.y - 10, vx: (Math.random() - 0.5) * 50, vy: -250 - Math.random() * 120, t: 0, life: 0.65 + Math.random() * 0.3, size: 2.2, c: '#fff3d0', k: 'rk', col: Math.random() < 0.35 ? '#ffd24a' : u.c.color });
}
function burst(pt) {
  for (var n = 0; n < 30; n++) {
    var a = n / 30 * 6.2832, sp = 50 + Math.random() * 90;
    parts.push({ x: pt.x, y: pt.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: 0.9 + Math.random() * 0.6, size: 1.9, c: n % 3 ? pt.col : '#fff3d0', k: 'fw' });
  }
}

R.draw = function (b, ui, dt) {
  if (!ctx) return;
  time += dt;
  cheering = b.result === 'won';
  if (cheering) cheer(b, dt);
  vs = Math.max(1, Math.min(1.5, 0.95 / cam.s));
  ts = 1 / Math.min(1, cam.s);
  consume(b);
  if (b.W && (b.W !== W || b.H !== H)) growField(b);      /* new ground opened */
  updateCam(b, ui, dt);
  var g = ctx, i, u, s;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#05070a'; g.fillRect(0, 0, cw, ch);
  var shx = shake > 0.2 ? (Math.random() - 0.5) * shake : 0, shy = shake > 0.2 ? (Math.random() - 0.5) * shake : 0;
  shake *= Math.pow(0.004, dt);
  g.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, (-cam.x * cam.s + shx) * dpr, (-cam.y * cam.s + shy) * dpr);
  g.drawImage(terrain, 0, 0);
  vignette(g);

  /* hazards */
  for (i = 0; i < b.vents.length; i++) {
    var v = b.vents[i], gl = 0.35 + 0.25 * Math.sin(time * 2 + i);
    var gr = g.createRadialGradient(v.x, v.y, 2, v.x, v.y, 22); gr.addColorStop(0, 'rgba(255,170,60,' + (gl + 0.3) + ')'); gr.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = gr; circle(g, v.x, v.y, 22);
  }
  for (i = 0; i < b.haz.length; i++) {
    var hz = b.haz[i];
    if (hz.k === 'spore') {      /* the puffball swells as it gets ready */
      var pf = Math.max(0, 1 - hz.t / (hz.every || 1)), pr2 = 9 + 9 * pf;
      g.fillStyle = 'rgba(200,140,255,' + (0.45 + 0.4 * pf) + ')'; circle(g, hz.x, hz.y, pr2);
      g.fillStyle = 'rgba(240,220,255,0.7)'; circle(g, hz.x - pr2 * 0.3, hz.y - pr2 * 0.3, pr2 * 0.35);
    } else if (hz.k === 'pylon') {      /* the coil brightens before it fires */
      var pc = Math.max(0, 1 - hz.t / (hz.every || 1));
      g.fillStyle = 'rgba(255,245,150,' + (0.3 + 0.6 * pc * pc) + ')'; circle(g, hz.x, hz.y, 6 + 4 * pc);
      if (pc > 0.7 && Math.random() < 0.3 && parts.length < 800) parts.push({ x: hz.x + (Math.random() - 0.5) * 16, y: hz.y + (Math.random() - 0.5) * 16, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, t: 0, life: 0.2, size: 2, c: '#fff6a0', k: 'spark' });
    } else if (hz.k === 'well') {      /* rings that close on the core */
      g.lineWidth = 1.5;
      for (var wk = 0; wk < 3; wk++) {
        var wf = ((time * 0.35 + wk / 3) % 1), wr = hz.r * (1 - wf);
        g.strokeStyle = 'rgba(224,90,176,' + (0.35 * wf) + ')'; g.beginPath(); g.arc(hz.x, hz.y, Math.max(2, wr), time * 1.5 + wk, time * 1.5 + wk + 4.4); g.stroke();
      }
      g.fillStyle = '#05030a'; circle(g, hz.x, hz.y, 14);
      g.strokeStyle = 'rgba(224,90,176,0.9)'; g.lineWidth = 2; ring(g, hz.x, hz.y, 16 + Math.sin(time * 4) * 2);
    }
  }
  for (i = 0; i < b.zones.length; i++) {
    s = b.zones[i];
    if (s.kind === 'spore') {      /* a spore cloud that thins as it fades */
      var sf2 = 1 - Math.max(0, (s.t - (s.dur - 1.5)) / 1.5);
      g.fillStyle = 'rgba(180,120,220,' + 0.2 * sf2 + ')'; circle(g, s.x, s.y, s.r);
      g.fillStyle = 'rgba(210,170,240,' + 0.12 * sf2 + ')'; circle(g, s.x + Math.sin(time + i) * 10, s.y + Math.cos(time * 0.8 + i) * 8, s.r * 0.65);
      continue;
    }
    if (s.kind === 'toxic') {
      if (Math.random() < 0.04 && parts.length < 800) parts.push({ x: s.x + (Math.random() - 0.5) * s.r, y: s.y + (Math.random() - 0.5) * s.r * 0.8, vx: 0, vy: -6, t: 0, life: 0.8, size: 3 + Math.random() * 3, c: 'rgba(200,240,90,0.7)', k: 'bubble' });
    } else {
      var fl = 1 - Math.max(0, (s.t - (s.dur - 1)));
      g.fillStyle = 'rgba(255,110,30,' + 0.16 * fl + ')'; circle(g, s.x, s.y, s.r);
      if (parts.length < 800 && Math.random() < 0.5 * fl) { var fa = Math.random() * 6.28, fr = Math.sqrt(Math.random()) * s.r; parts.push({ x: s.x + Math.cos(fa) * fr, y: s.y + Math.sin(fa) * fr, vx: 0, vy: -26, t: 0, life: 0.5, size: 6 + Math.random() * 6, c: BOOM.fire[Math.floor(Math.random() * 3)], k: 'fire' }); }
    }
  }

  /* camps while choosing the landing zone */
  if (b.phase === 'deploy') {
    g.setLineDash([8, 8]);
    for (i = 0; i < b.camps.length; i++) {
      var c = b.camps[i], agr = D.TUNE.aggro * (b.wx.aggro && b.fac.ignore.indexOf(b.weather) < 0 ? b.wx.aggro : 1);
      g.lineWidth = 4 * ts; g.strokeStyle = 'rgba(0,0,0,0.3)'; ring(g, c.x, c.y, 112);
      g.lineWidth = 2 * ts; g.strokeStyle = 'rgba(255,70,54,0.85)'; ring(g, c.x, c.y, 112);
      g.lineWidth = 1.5 * ts; g.strokeStyle = 'rgba(200,40,30,0.4)'; ring(g, c.x, c.y, agr);
    }
    g.setLineDash([]);
  }

  for (i = 0; i < b.pods.length; i++) if (b.pods[i].landed) drawPod(g, b.pods[i], b);

  /* downed troopers */
  for (i = 0; i < b.downed.length; i++) {
    u = b.downed[i];
    g.save(); g.translate(u.x, u.y); g.rotate(u.a + 1.2); g.globalAlpha = 0.85;
    g.fillStyle = '#1a2028'; g.beginPath(); g.ellipse(0, 0, u.r * 1.1, u.r * 0.6, 0, 0, 6.2832); g.fill();
    g.fillStyle = u.c.color; circle(g, u.r * 0.6, 0, u.r * 0.4);
    g.restore();
    g.fillStyle = '#ff5a4a'; g.fillRect(u.x - 5, u.y - 16, 10, 3); g.fillRect(u.x - 1.5, u.y - 19.5, 3, 10);
  }

  /* supplies dropped by hostiles, on any mission */
  if (b.items) for (i = 0; i < b.items.length; i++) drawItem(g, b.items[i]);

  /* units, back to front */
  var list = b.units.filter(function (q) { return q.alive && !q.hidden && !gone.has(q); }).sort(function (a, c2) { return (a.kind === 'struct' ? -1e6 : a.y) - (c2.kind === 'struct' ? -1e6 : c2.y); });
  for (i = 0; i < list.length; i++) {
    u = list[i];
    if (u.kind === 'trooper') {
      drawTrooper(g, u);
      if (u.cloakT > b.t) { g.strokeStyle = 'rgba(200,210,230,0.7)'; g.lineWidth = 1.5; g.setLineDash([2, 5]); ring(g, u.x, u.y, (u.r + 9) * vs); g.setLineDash([]); }      /* Cloak Field */
    }
    else if (u.kind === 'turret') drawTurret(g, u);
    else if (u.kind === 'ally') drawAlly(g, u);
    else {
      drawEnemy(g, u, b);
      if (u.psiT > 0) { g.strokeStyle = 'rgba(211,140,255,0.85)'; g.lineWidth = 2; g.setLineDash([3, 4]); ring(g, u.x, u.y, (u.r + 7) * vs + Math.sin(time * 9)); g.setLineDash([]); }
    }
  }
  for (i = 0; i < list.length; i++) {
    u = list[i];
    if (u.healTgt) { g.strokeStyle = u.side === 0 ? 'rgba(111,214,154,0.8)' : 'rgba(255,120,100,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(u.healTgt.x, u.healTgt.y); g.stroke(); }
    if (u.ai === 'sniper' && u.sn && u.sn.alive && !u.idle && u.cd < 1.2) { g.strokeStyle = 'rgba(255,60,50,' + (0.7 - u.cd * 0.5) + ')'; g.lineWidth = 1; g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(u.sn.x, u.sn.y); g.stroke(); }
    bars(g, u, b);
  }

  /* an emergency extract: every trooper is locked on while it counts down, then lifted one by one in a column of light,
     the first 1.5 s before the end and the last 0.3 s before it; once the drop is over (b.lifted) any left go at once */
  if (b.extractT >= 0 || b.lifted) {
    var exT = b.lifted ? -1 : b.extractT, exAll = D.TUNE.extractTime || 8, exTro = [];
    for (i = 0; i < b.units.length; i++) { u = b.units[i]; if ((u.kind === 'trooper' || (u.kind === 'turret' && u.key === 'drone')) && u.side === 0 && u.alive && !u.hidden) exTro.push(u); }      /* Drone Rigger drones go with the squad */
    exTro.sort(function (a, c2) { return a.id - c2.id; });
    for (i = 0; i < exTro.length; i++) {
      u = exTro[i];
      if (lifting.has(u)) continue;
      if (exT <= 1.5 - 1.2 * (exTro.length > 1 ? i / (exTro.length - 1) : 0)) { lifting.add(u); teleOut({ x: u.x, y: u.y, r: u.r, u: u }); flash = Math.max(flash, 0.1); continue; }
      var exP = Math.max(0, Math.min(1, 1 - exT / exAll)), exR = (u.r + 16 - 7 * exP) * vs, exW = (6 + 9 * exP) * vs;
      var exG = g.createLinearGradient(u.x, u.y, u.x, u.y - 280);
      exG.addColorStop(0, 'rgba(176,122,240,' + (0.08 + 0.3 * exP) + ')'); exG.addColorStop(1, 'rgba(176,122,240,0)');
      g.fillStyle = exG; g.fillRect(u.x - exW, u.y - 280, exW * 2, 280);
      g.save(); g.setLineDash([6, 5]); g.lineDashOffset = -time * 40; g.strokeStyle = 'rgba(216,184,255,' + (0.35 + 0.55 * exP) + ')'; g.lineWidth = 1.5 + exP; ring(g, u.x, u.y, exR); g.restore();
      if (Math.random() < 0.08 + 0.4 * exP && parts.length < 800) parts.push({ x: u.x + (Math.random() - 0.5) * exR * 2, y: u.y + (Math.random() - 0.5) * exR, vx: 0, vy: -50 - 90 * exP, t: 0, life: 0.6, size: 1.6 + Math.random() * 1.6, c: Math.random() < 0.5 ? '#d8b8ff' : '#8fe9ff', k: 'glow' });
    }
  }

  /* shells in the air */
  for (i = 0; i < b.proj.length; i++) {
    var p = b.proj[i], f = Math.min(1, p.t / p.dur), arc = Math.sin(f * 3.1416) * 26;
    g.fillStyle = 'rgba(0,0,0,0.3)'; circle(g, p.x, p.y, 3);
    g.fillStyle = p.kind === 'acid' ? '#b6e84a' : (p.kind === 'rocket' ? '#ffb347' : '#2a2a2a');
    circle(g, p.x, p.y - arc, p.kind === 'grenade' ? 3 : 3.6);
    if (p.kind === 'rocket' && parts.length < 800) parts.push({ x: p.x, y: p.y - arc, vx: 0, vy: 0, t: 0, life: 0.25, size: 3, c: 'rgba(200,200,200,0.5)', k: 'smoke' });
  }

  /* warnings for everything about to land */
  for (i = 0; i < b.strikes.length; i++) telegraph(g, b, b.strikes[i]);

  /* tracers */
  g.lineCap = 'round';
  for (i = tracers.length - 1; i >= 0; i--) {
    var t = tracers[i]; t.t += dt;
    if (t.t > 0.09) { tracers.splice(i, 1); continue; }
    g.globalAlpha = 1 - t.t / 0.09; g.strokeStyle = t.c; g.lineWidth = t.w;
    g.beginPath(); g.moveTo(t.x1, t.y1); g.lineTo(t.x2, t.y2); g.stroke();
  }
  g.globalAlpha = 1; g.lineCap = 'butt';

  /* particles */
  for (i = parts.length - 1; i >= 0; i--) {
    var pt = parts[i]; pt.t += dt;
    if (pt.t >= pt.life) { if (pt.k === 'rk') burst(pt); parts.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    var pf = pt.t / pt.life;
    if (pt.k === 'rk') { pt.vy += 170 * dt; g.globalAlpha = 1; g.fillStyle = pt.c; circle(g, pt.x, pt.y, pt.size); }
    else if (pt.k === 'fw') { pt.vy += 55 * dt; pt.vx *= 0.97; pt.vy *= 0.97; g.globalAlpha = 1 - pf; g.fillStyle = pt.c; circle(g, pt.x, pt.y, pt.size * (1 - pf * 0.5)); }
    else if (pt.k === 'smoke') { pt.vx *= 0.96; pt.vy *= 0.96; g.globalAlpha = (1 - pf) * 0.8; g.fillStyle = pt.c; circle(g, pt.x, pt.y, pt.size * (0.6 + pf)); }
    else if (pt.k === 'fire') { g.globalAlpha = (1 - pf) * 0.85; g.fillStyle = pt.c; circle(g, pt.x, pt.y, pt.size * (1 - pf * 0.6)); }
    else if (pt.k === 'glow' || pt.k === 'bubble') { g.globalAlpha = 1 - pf; g.fillStyle = pt.c; circle(g, pt.x, pt.y, pt.size); }
    else { pt.vx *= 0.93; pt.vy *= 0.93; g.globalAlpha = 1 - pf; g.fillStyle = pt.c; g.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size); }
  }
  g.globalAlpha = 1;

  /* shock rings */
  for (i = rings.length - 1; i >= 0; i--) {
    var rg = rings[i]; rg.t += dt;
    if (rg.t >= rg.life) { rings.splice(i, 1); continue; }
    var rf = rg.t / rg.life, rr = rg.rev ? rg.r * (1 - rf * 0.7) : rg.r * (0.25 + 0.75 * Math.sqrt(rf));
    if (rg.fill && rf < 0.35) { g.globalAlpha = (0.35 - rf) * 2; g.fillStyle = rg.fill; circle(g, rg.x, rg.y, rr); }
    g.globalAlpha = 1 - rf; g.strokeStyle = rg.c; g.lineWidth = 3 * (1 - rf) + 1; ring(g, rg.x, rg.y, rr);
  }
  g.globalAlpha = 1;

  /* the lance */
  for (i = beams.length - 1; i >= 0; i--) {
    var bm = beams[i]; bm.t += dt;
    if (bm.t >= bm.life) { beams.splice(i, 1); continue; }
    var bf = 1 - bm.t / bm.life, bw = bm.r * 0.9 * bf;
    var tx = bm.x + 150, ty = bm.y - 1400;
    g.globalAlpha = bf;
    g.fillStyle = 'rgba(110,210,255,0.45)'; poly(g, [bm.x - bw, bm.y, bm.x + bw, bm.y, tx + bw * 0.4, ty, tx - bw * 0.4, ty]); g.fill();
    g.fillStyle = '#ffffff'; poly(g, [bm.x - bw * 0.4, bm.y, bm.x + bw * 0.4, bm.y, tx + bw * 0.15, ty, tx - bw * 0.15, ty]); g.fill();
    g.fillStyle = '#ffffff'; circle(g, bm.x, bm.y, bm.r * 0.7 * bf);
    g.globalAlpha = 1;
  }
  /* teleport columns: out (a body of light that stretches up and thins) or in (the same, run the other way) */
  for (i = teles.length - 1; i >= 0; i--) {
    var tl = teles[i]; tl.t += dt;
    if (tl.t >= tl.life) { if (tl.u) gone.add(tl.u); teles.splice(i, 1); continue; }
    var tq = tl.t / tl.life, tw = tl.r * 1.7 * vs * (tq < 0.2 ? tq / 0.2 : 1 - (tq - 0.2) / 0.8), ttop = tl.y - 1000;
    if (tl.u && tq > 0.3) gone.add(tl.u);      /* the trooper is gone once the light has them */
    g.globalAlpha = 1 - tq * 0.5;
    g.fillStyle = 'rgba(176,122,240,0.3)'; g.fillRect(tl.x - tw * 2, ttop, tw * 4, tl.y - ttop);
    g.fillStyle = 'rgba(143,233,255,0.5)'; g.fillRect(tl.x - tw, ttop, tw * 2, tl.y - ttop);
    g.fillStyle = '#ffffff'; g.fillRect(tl.x - tw * 0.35, ttop, tw * 0.7, tl.y - ttop);
    if (tq < 0.6) {
      var tbq = tq / 0.6, tsq = tl.inb ? 1 - tbq : tbq;
      g.globalAlpha = tl.inb ? 0.4 + 0.6 * (1 - tbq) : 1 - tbq * 0.5; g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(tl.x, tl.y - 4 - 34 * tsq, Math.max(1, tl.r * (1.3 - 0.95 * tsq) * vs), tl.r * (1.5 + 2.8 * tsq) * vs, 0, 0, 6.2832); g.fill();
    }
    g.globalAlpha = 1;
  }
  for (i = bolts.length - 1; i >= 0; i--) {
    var bo = bolts[i]; bo.t += dt;
    if (bo.t >= bo.life) { bolts.splice(i, 1); continue; }
    var rn = Sim.mkRng(Math.floor(bo.seed) + 1), bx = bo.x + 60, by = bo.y - 900;
    g.globalAlpha = 1 - bo.t / bo.life; g.strokeStyle = '#eaf8ff'; g.lineWidth = 3; g.shadowColor = '#8fd0ff'; g.shadowBlur = 14;
    g.beginPath(); g.moveTo(bx, by);
    for (var sgi = 1; sgi <= 12; sgi++) { var ff = sgi / 12; g.lineTo(bx + (bo.x - bx) * ff + (sgi < 12 ? (rn() - 0.5) * 50 : 0), by + (bo.y - by) * ff); }
    g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1;
  }

  /* aircraft */
  for (i = jets.length - 1; i >= 0; i--) {
    var j = jets[i]; j.t += dt;
    if (j.t >= j.dur) { jets.splice(i, 1); continue; }
    var jf = j.t / j.dur - 0.5, jx = j.x + Math.cos(j.ang) * j.len * 2.6 * jf, jy = j.y + Math.sin(j.ang) * j.len * 2.6 * jf;
    g.save(); g.translate(jx + 14, jy + 22); g.rotate(j.ang); g.fillStyle = 'rgba(0,0,0,0.3)'; poly(g, [26, 0, -16, -20, -8, 0, -16, 20]); g.fill(); g.restore();
    g.save(); g.translate(jx, jy); g.rotate(j.ang);
    g.fillStyle = '#39424f'; poly(g, [30, 0, -16, -22, -8, 0, -16, 22]); g.fill();
    g.fillStyle = '#7fb2e5'; poly(g, [18, 0, 4, -4, 4, 4]); g.fill();
    g.fillStyle = '#ffb347'; circle(g, -12, 0, 3 + Math.random() * 2);
    g.restore();
  }
  for (i = 0; i < b.pods.length; i++) if (!b.pods[i].landed) drawPod(g, b.pods[i], b);

  overlay(g, b, ui);
  orderMarks(g, b, ui);

  /* floating words */
  g.textAlign = 'center';
  for (i = floats.length - 1; i >= 0; i--) {
    var fl2 = floats[i]; fl2.t += dt;
    var fll = fl2.life || 1.2;
    if (fl2.t > fll) { floats.splice(i, 1); continue; }
    g.globalAlpha = Math.min(1, 1.6 - 1.6 * fl2.t / fll); g.font = (fl2.big ? '700 ' + Math.round(15 * ts) + 'px ' : '600 ' + Math.round(10 * ts) + 'px ') + 'system-ui, sans-serif';
    if (fl2.life) { var fw = g.measureText(fl2.s).width / 2 + 6; fl2.x = Math.max(Math.max(0, cam.x) + fw, Math.min(Math.min(W, cam.x + cam.vw) - fw, fl2.x)); }      /* a spoken line stays on the screen */
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillText(fl2.s, fl2.x + 1, fl2.y - fl2.t * 22 + 1);
    g.fillStyle = fl2.c; g.fillText(fl2.s, fl2.x, fl2.y - fl2.t * 22);
  }
  g.globalAlpha = 1;

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.save();
  g.beginPath(); g.rect(Math.max(0, -cam.x * cam.s), Math.max(0, -cam.y * cam.s), Math.min(cw, W * cam.s), Math.min(ch, H * cam.s)); g.clip();
  if (b._wxK !== b.weather) { b._wxK = b.weather; initWeather(b); }      /* a Weather Machine changed the sky */
  weather(g, b, dt);
  if (flash > 0.01) { g.fillStyle = 'rgba(255,255,255,' + flash + ')'; g.fillRect(0, 0, cw, ch); flash *= Math.pow(0.002, dt); }
  g.restore();
};

function drawSpectre(g, x, y, a, shade) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = shade ? 'rgba(0,0,0,0.28)' : '#2c343f';
  g.fillRect(-34, -6, 68, 12);                       /* fuselage */
  g.fillRect(-6, -46, 14, 92);                       /* wings */
  g.fillRect(-34, -16, 9, 32);                       /* tailplane */
  if (!shade) {
    g.fillStyle = '#3d4756'; g.fillRect(-2, -38, 9, 6); g.fillRect(-2, -24, 9, 6); g.fillRect(-2, 18, 9, 6); g.fillRect(-2, 32, 9, 6);      /* four engines */
    g.fillStyle = '#7fb2e5'; g.fillRect(26, -3, 7, 6);
    g.fillStyle = 'rgba(255,190,90,' + (0.5 + 0.5 * Math.sin(time * 30)) + ')'; circle(g, 10, -7, 1.6); circle(g, -4, -7, 1.6);      /* the guns on the inside of the turn */
  }
  g.restore();
}

function telegraph(g, b, s) {
  var f = Math.min(1, s.t / (s.delay || 0.01)), own = s.side === 0;
  if (s.k === 'spectre') {
    g.lineWidth = 1.5; g.setLineDash([3, 8]);
    if (!s.hit) { g.strokeStyle = 'rgba(255,236,190,0.65)'; g.lineWidth = 2; ring(g, s.x, s.y, s.rad); g.setLineDash([]); return; }
    g.strokeStyle = 'rgba(255,236,190,0.18)'; ring(g, s.x, s.y, s.rad);
    g.strokeStyle = 'rgba(255,236,190,0.1)'; g.beginPath(); g.ellipse(s.x, s.y, 250, 160, 0, 0, 6.2832); g.stroke(); g.setLineDash([]);
    var se = (s.t - s.delay) * 0.42, sx = s.gx !== undefined ? s.gx : s.x + 250, sy = s.gy !== undefined ? s.gy : s.y, sa = Math.atan2(Math.cos(se) * 160, -Math.sin(se) * 250);
    drawSpectre(g, sx + 24, sy + 36, sa, true); drawSpectre(g, sx, sy, sa, false);
    return;
  }
  if (s.k === 'shuttle') {
    /* it comes in low from the north east, sits with its ramp down, then climbs away */
    var up = s.hit ? Math.max(0, (s.t - s.delay) - (s.dur - 1)) : 1 - f, hx = s.x + up * 220, hy = s.y - up * 300, hs = 1 + up * 0.6;
    g.strokeStyle = s.hit ? 'rgba(127,225,255,0.22)' : 'rgba(127,225,255,0.6)'; g.setLineDash([6, 6]); g.lineWidth = 2; ring(g, s.x, s.y, s.rad); g.setLineDash([]);
    g.fillStyle = 'rgba(0,0,0,' + (0.32 - up * 0.2) + ')'; g.fillRect(s.x - 20, s.y - 8, 40, 18);
    g.save(); g.translate(hx, hy); g.scale(hs, hs);
    g.fillStyle = '#39424f'; g.fillRect(-18, -9, 36, 18); g.fillRect(-28, -3, 56, 6);
    g.fillStyle = '#4a5666'; g.fillRect(-12, -7, 24, 14);
    g.fillStyle = '#7fb2e5'; g.fillRect(12, -4, 6, 8);
    g.fillStyle = 'rgba(127,225,255,' + (0.5 + 0.5 * Math.sin(time * 20)) + ')'; circle(g, -26, -3, 2.4); circle(g, -26, 3, 2.4); circle(g, 26, -3, 2.4); circle(g, 26, 3, 2.4);
    if (s.hit && !up) { g.fillStyle = '#2a323c'; g.fillRect(-6, 9, 12, 7); }      /* the ramp */
    g.restore();
    return;
  }
  if (s.k === 'beam') {
    g.strokeStyle = 'rgba(176,122,240,' + (0.4 + 0.5 * f) + ')'; g.lineWidth = 2; ring(g, s.x, s.y, s.rad);
    g.globalAlpha = 0.2 + 0.6 * f; g.strokeStyle = '#d8b8ff'; g.lineWidth = 2 + 6 * f; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 1400); g.stroke(); g.globalAlpha = 1;
    return;
  }
  if (s.k === 'gunship') {
    if (!s.hit) { g.strokeStyle = 'rgba(255,210,122,0.6)'; g.setLineDash([6, 6]); g.lineWidth = 2; ring(g, s.x, s.y, s.rad); g.setLineDash([]); return; }
    g.strokeStyle = 'rgba(255,210,122,0.22)'; g.lineWidth = 1.5; ring(g, s.x, s.y, s.rad);
    var e = s.t - s.delay, gx = s.gx !== undefined ? s.gx : s.x + 170, gy = s.gy !== undefined ? s.gy : s.y, ga = Math.atan2(Math.cos(e * 0.9) * 110, -Math.sin(e * 0.9) * 170);
    g.save(); g.translate(gx + 16, gy + 26); g.rotate(ga); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-22, -6, 44, 12); g.fillRect(-6, -24, 12, 48); g.restore();
    g.save(); g.translate(gx, gy); g.rotate(ga); g.fillStyle = '#39424f'; g.fillRect(-24, -6, 48, 12); g.fillRect(-6, -26, 12, 52); g.fillStyle = '#7fb2e5'; g.fillRect(14, -3, 8, 6); g.restore();
    return;
  }
  if (s.hit) {
    if (s.k === 'barrage') { g.strokeStyle = 'rgba(255,170,80,0.5)'; g.setLineDash([10, 8]); g.lineWidth = 2; ring(g, s.x, s.y, s.rad); g.setLineDash([]); }
    return;
  }
  if (s.line) {
    if (!s.jet && s.t > s.delay - 0.5) { s.jet = true; jets.push({ x: s.x, y: s.y, ang: s.ang, len: s.len, t: 0, dur: 1.1 }); R.sound && R.sound('jet'); }
    g.save(); g.translate(s.x, s.y); g.rotate(s.ang);
    g.fillStyle = 'rgba(255,180,80,' + (0.08 + 0.14 * f) + ')'; g.fillRect(-s.len / 2, -s.rad, s.len, s.rad * 2);
    g.strokeStyle = 'rgba(255,200,110,0.85)'; g.lineWidth = 2; g.setLineDash([10, 6]); g.strokeRect(-s.len / 2, -s.rad, s.len, s.rad * 2); g.setLineDash([]);
    g.fillStyle = 'rgba(255,200,110,0.9)'; poly(g, [s.len / 2 + 14, 0, s.len / 2, -9, s.len / 2, 9]); g.fill();
    g.restore();
    return;
  }
  var col = own ? (s.k === 'ion' ? '120,225,255' : s.k === 'lance' || s.k === 'spot' ? '150,235,255' : s.k === 'zap' ? '216,184,255' : '255,180,80') : (s.k === 'bolt' || s.k === 'arc' ? '230,245,255' : s.k === 'vent' ? '255,120,30' : s.k === 'spore' ? '200,140,255' : s.k === 'debris' ? '255,160,70' : s.k === 'nova' ? '176,122,240' : '255,70,60');
  g.fillStyle = 'rgba(' + col + ',' + (0.06 + 0.2 * f) + ')'; circle(g, s.x, s.y, s.rad);
  g.strokeStyle = 'rgba(' + col + ',0.9)'; g.lineWidth = s.sub ? 1.2 : 2; ring(g, s.x, s.y, s.rad);
  g.lineWidth = 1.5; ring(g, s.x, s.y, Math.max(1, s.rad * (1 - f)));
  if (s.k === 'lance' || s.k === 'spot' || s.k === 'ion' || s.k === 'barrage') {
    g.beginPath(); g.moveTo(s.x - s.rad - 10, s.y); g.lineTo(s.x - s.rad * 0.4, s.y); g.moveTo(s.x + s.rad * 0.4, s.y); g.lineTo(s.x + s.rad + 10, s.y);
    g.moveTo(s.x, s.y - s.rad - 10); g.lineTo(s.x, s.y - s.rad * 0.4); g.moveTo(s.x, s.y + s.rad * 0.4); g.lineTo(s.x, s.y + s.rad + 10); g.stroke();
    if (s.k === 'lance') { g.globalAlpha = 0.25 + 0.5 * f; g.strokeStyle = '#bff4ff'; g.lineWidth = 1 + 3 * f; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x + 150, s.y - 1400); g.stroke(); g.globalAlpha = 1; }
  }
  if (s.k === 'debris') {      /* the wreck coming down: a burning streak that reaches the ground as it lands */
    var dx2 = s.x - 140 * (1 - f), dy2 = s.y - 700 * (1 - f);
    g.globalAlpha = 0.3 + 0.6 * f; g.strokeStyle = '#ffb070'; g.lineWidth = 2 + 3 * f; g.beginPath(); g.moveTo(dx2, dy2); g.lineTo(dx2 - 40, dy2 - 200); g.stroke();
    g.fillStyle = '#fff0c0'; circle(g, dx2, dy2, 3 + 4 * f); g.globalAlpha = 1;
  }
}

/* posts, orders and who is selected */
function flag(g, x, y, col, a) {
  g.globalAlpha = a;
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 4 * ts; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 18 * ts); g.stroke();
  g.strokeStyle = col; g.lineWidth = 2 * ts; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 18 * ts); g.stroke();
  g.fillStyle = col; poly(g, [x, y - 18 * ts, x + 11 * ts, y - 14 * ts, x, y - 10 * ts]); g.fill();
  g.beginPath(); g.ellipse(x, y, 5 * ts, 2.5 * ts, 0, 0, 6.2832); g.stroke();
  g.globalAlpha = 1;
}
function dash(g, x1, y1, x2, y2, col, a) { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = 1.6 * ts; g.setLineDash([5 * ts, 5 * ts]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
function tagText(g, s, x, y, col) { g.font = '700 ' + Math.round(10 * ts) + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.8)'; g.fillText(s, x + 1, y + 1); g.fillStyle = col; g.fillText(s, x, y); }

function orderMarks(g, b, ui) {
  if (!ui) return;
  var O = D.ORDERS, sel = ui.sel || [], gh = ui.ghost, i, u, on, o, q, w;
  if (b.phase === 'deploy') {
    var wx0 = b.wind ? b.wind.x : 0, wy0 = b.wind ? b.wind.y : 0;
    for (i = 0; i < (b.lzs || []).length; i++) {
      g.strokeStyle = '#ffe2b0'; g.globalAlpha = 0.85; g.lineWidth = 2 * ts; g.setLineDash([6, 5]); ring(g, b.lzs[i].x + wx0, b.lzs[i].y + wy0, 30); g.setLineDash([]); g.globalAlpha = 1;
      tagText(g, 'POD ' + (i + 1), b.lzs[i].x + wx0, b.lzs[i].y + wy0 + 4 * ts, '#ffe2b0');
    }
    if (!ui.lz) return;
    var lx = ui.lz.x + wx0, ly = ui.lz.y + wy0, at = {};
    if (b.lzs && b.lzs.length) {      /* an extra pod: its troopers in a ring round the landing zone */
      var wing = b.wings[b.lzs.length - 1] || [];
      g.strokeStyle = '#7fe1ff'; g.lineWidth = 2 * ts; ring(g, lx, ly, 30);
      tagText(g, 'POD ' + (b.lzs.length + 1), lx, ly - 40 * ts, '#7fe1ff');
      for (i = 0; i < wing.length; i++) {
        var wa = -1.57 + i / Math.max(1, wing.length) * 6.283, wxp = lx + Math.cos(wa) * 52, wyp = ly + Math.sin(wa) * 52, wc = D.CLASSES[wing[i].cls], wr = 11 * Math.max(1, ts * 0.9);
        dash(g, lx, ly, wxp, wyp, '#ffffff', 0.28);
        g.fillStyle = 'rgba(0,0,0,0.55)'; circle(g, wxp + 1, wyp + 2, wr + 2);
        g.fillStyle = wc.color; circle(g, wxp, wyp, wr);
        g.font = '700 ' + Math.round(8.5 * Math.max(1, ts * 0.9)) + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#0b0f15'; g.fillText(D.CODE[wing[i].cls], wxp, wyp + 3 * Math.max(1, ts * 0.9));
      }
      return;
    }
    if (sel.length || gh) { g.strokeStyle = 'rgba(127,225,255,0.45)'; g.lineWidth = 1.5 * ts; g.setLineDash([4, 7]); ring(g, lx, ly, D.POST_MAX); g.setLineDash([]); }
    /* which way the formation faces */
    g.save(); g.translate(lx, ly); g.rotate(b.face);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 5 * ts; g.beginPath(); g.moveTo(100, 0); g.lineTo(140, 0); g.stroke();
    g.strokeStyle = '#ffe2b0'; g.lineWidth = 2.5 * ts; g.beginPath(); g.moveTo(100, 0); g.lineTo(140, 0); g.stroke();
    g.fillStyle = '#ffe2b0'; poly(g, [154, 0, 138, -9 * ts, 138, 9 * ts]); g.fill();
    g.restore();
    for (i = 0; i < b.squad.length; i++) {
      q = Sim.planPost(b, b.squad[i].id, lx, ly);
      if (gh && gh.ids.indexOf(b.squad[i].id) >= 0) { q = { x: q.x + gh.dx, y: q.y + gh.dy }; var gd = Math.hypot(q.x - lx, q.y - ly); if (gd > D.POST_MAX) { q.x = lx + (q.x - lx) * D.POST_MAX / gd; q.y = ly + (q.y - ly) * D.POST_MAX / gd; } }
      at[b.squad[i].id] = q;
    }
    for (i = 0; i < b.squad.length; i++) {
      var t = b.squad[i], k = Sim.orderOf(b, t.id), c = D.CLASSES[t.cls];
      o = O[k]; q = at[t.id]; on = sel.indexOf(t.id) >= 0;
      dash(g, lx, ly, q.x, q.y, '#ffffff', 0.28);
      w = k === 'escort' ? at[Sim.wardOf(b, t.id)] : null;
      if (w) dash(g, q.x, q.y, w.x, w.y, o.color, 0.95);
      if (on && (k === 'hold' || k === 'screen')) { g.strokeStyle = o.color; g.globalAlpha = 0.4; g.lineWidth = 1.5 * ts; g.setLineDash([6, 6]); ring(g, q.x, q.y, o.reach); g.setLineDash([]); g.globalAlpha = 1; }
      var rr = 11 * Math.max(1, ts * 0.9);
      g.fillStyle = 'rgba(0,0,0,0.55)'; circle(g, q.x + 1, q.y + 2, rr + 2);
      g.fillStyle = c.color; circle(g, q.x, q.y, rr);
      g.strokeStyle = on ? '#ffffff' : 'rgba(0,0,0,0.65)'; g.lineWidth = (on ? 3 : 1.5) * ts; ring(g, q.x, q.y, rr + (on ? 2 : 0));
      g.font = '700 ' + Math.round(8.5 * Math.max(1, ts * 0.9)) + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#0b0f15'; g.fillText(D.CODE[t.cls], q.x, q.y + 3 * Math.max(1, ts * 0.9));
      if (k !== 'push') tagText(g, o.name.toUpperCase(), q.x, q.y + rr + 11 * ts, o.color);
    }
    return;
  }
  if (b.phase !== 'fight') return;
  for (i = 0; i < b.deployed.length; i++) {
    u = b.deployed[i];
    if (!u.alive || u.downed) continue;
    on = sel.indexOf(u.tr.id) >= 0; o = O[u.order];
    if (on) {
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 4 * ts; ring(g, u.x, u.y, (u.r + 9) * vs);
      g.strokeStyle = '#ffffff'; g.lineWidth = 2 * ts; ring(g, u.x, u.y, (u.r + 9) * vs);
      g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1.2 * ts; ring(g, u.x, u.y, Sim.effRange(b, u));       /* weapon reach */
    }
    if (!u.own) continue;
    if ((u.order === 'hold' || u.order === 'screen' || u.go) && u.ax !== undefined) {
      if (Math.hypot(u.x - u.ax, u.y - u.ay) > 16) dash(g, u.x, u.y, u.ax, u.ay, o.color, on ? 0.9 : 0.4);
      flag(g, u.ax, u.ay, o.color, on ? 1 : 0.5);
      if (on && o.reach) { g.strokeStyle = o.color; g.globalAlpha = 0.35; g.lineWidth = 1.5 * ts; g.setLineDash([6, 6]); ring(g, u.ax, u.ay, o.reach); g.setLineDash([]); g.globalAlpha = 1; }
    }
    if (u.order === 'escort') { w = Sim.unitOf(b, u.ward); if (w) dash(g, u.x, u.y, w.x, w.y, o.color, on ? 0.95 : 0.45); }
  }
  if (gh) for (i = 0; i < gh.ids.length; i++) {
    u = Sim.unitOf(b, gh.ids[i]);
    if (u) { dash(g, u.x, u.y, u.x + gh.dx, u.y + gh.dy, '#ffffff', 0.9); flag(g, u.x + gh.dx, u.y + gh.dy, '#ffffff', 1); }
  }
  if (ui.box) { g.fillStyle = 'rgba(127,225,255,0.1)'; g.strokeStyle = 'rgba(127,225,255,0.9)'; g.lineWidth = 1.5 * ts; g.beginPath(); g.rect(Math.min(ui.box.x1, ui.box.x2), Math.min(ui.box.y1, ui.box.y2), Math.abs(ui.box.x2 - ui.box.x1), Math.abs(ui.box.y2 - ui.box.y1)); g.fill(); g.stroke(); }
}

/* landing zone picker and call-in aiming */
function overlay(g, b, ui) {
  if (!ui || ui.mx === undefined) return;
  var x = ui.mx, y = ui.my, T = D.TUNE;
  if (b.phase === 'deploy') {
    var lx = x, ly = y, rad = T.podRad * (b.ups.shock ? 1.25 : 1);
    if (b.wind) {
      lx = x + b.wind.x; ly = y + b.wind.y;
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(lx, ly); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(255,255,255,0.6)'; ring(g, x, y, 6);
    }
    g.fillStyle = 'rgba(255,180,80,0.14)'; circle(g, lx, ly, rad);
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 5 * ts; ring(g, lx, ly, rad);
    g.strokeStyle = '#ffb347'; g.lineWidth = 2.2 * ts; ring(g, lx, ly, rad);
    g.setLineDash([3, 5]); ring(g, lx, ly, 22 + Math.sin(time * 5) * 3); g.setLineDash([]);
    g.beginPath(); g.moveTo(lx - rad - 8, ly); g.lineTo(lx - 12, ly); g.moveTo(lx + 12, ly); g.lineTo(lx + rad + 8, ly); g.moveTo(lx, ly - rad - 8); g.lineTo(lx, ly - 12); g.moveTo(lx, ly + 12); g.lineTo(lx, ly + rad + 8); g.stroke();
    g.font = '700 ' + Math.round(12 * ts) + 'px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillText('LANDING ZONE', lx + 1, ly - rad - 11);
    g.fillStyle = '#ffd9a0'; g.fillText('LANDING ZONE', lx, ly - rad - 12);
    return;
  }
  if (!ui.sid) return;
  var s = D.SUPPORT[ui.sid], sc = Sim.scatter(b, ui.sid), danger = false, i, u;
  var col = s.cat === 'orbital' ? '150,235,255' : s.cat === 'air' ? '255,200,110' : '255,180,80';
  if (s.line) {
    g.save(); g.translate(x, y); g.rotate(ui.ang || 0);
    g.fillStyle = 'rgba(' + col + ',0.16)'; g.fillRect(-s.len / 2, -s.rad, s.len, s.rad * 2);
    g.strokeStyle = 'rgba(' + col + ',0.95)'; g.lineWidth = 2; g.strokeRect(-s.len / 2, -s.rad, s.len, s.rad * 2);
    g.fillStyle = 'rgba(' + col + ',0.95)'; poly(g, [s.len / 2 + 16, 0, s.len / 2, -10, s.len / 2, 10]); g.fill();
    g.restore();
    var cx = Math.cos(ui.ang || 0), cy = Math.sin(ui.ang || 0);
    for (i = 0; i < b.units.length; i++) { u = b.units[i]; if (u.alive && u.kind === 'trooper' && Math.abs((u.x - x) * cx + (u.y - y) * cy) < s.len / 2 + s.rad && Math.abs(-(u.x - x) * cy + (u.y - y) * cx) < s.rad + 14) danger = true; }
  } else {
    var px = x, py = y;
    if (s.pod && b.wind) {
      px = x + b.wind.x; py = y + b.wind.y;
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.stroke(); g.setLineDash([]);
    }
    var rad2 = s.pod ? (ui.sid === 'supply' ? s.rad : T.podRad * (b.ups.shock ? 1.25 : 1)) : s.rad;
    g.fillStyle = 'rgba(' + (ui.sid === 'supply' ? '111,214,154' : col) + ',0.14)'; circle(g, px, py, rad2);
    g.strokeStyle = 'rgba(' + (ui.sid === 'supply' ? '111,214,154' : col) + ',0.95)'; g.lineWidth = 2; ring(g, px, py, rad2);
    g.beginPath(); g.moveTo(px - 10, py); g.lineTo(px + 10, py); g.moveTo(px, py - 10); g.lineTo(px, py + 10); g.stroke();
    if (sc > 1) { g.setLineDash([5, 6]); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5; ring(g, px, py, rad2 + sc); g.setLineDash([]); }
    if (!s.pod && !s.safe && ui.sid !== 'gunship' && ui.sid !== 'spectre' && ui.sid !== 'ion') for (i = 0; i < b.units.length; i++) { u = b.units[i]; if (u.alive && u.kind === 'trooper' && Math.hypot(u.x - px, u.y - py) < rad2 + sc * 0.5 + 10) danger = true; }
  }
  g.font = '700 ' + Math.round(12 * ts) + 'px system-ui, sans-serif'; g.textAlign = 'center';
  var lbl = danger ? 'DANGER CLOSE' : s.name.toUpperCase(), lyy = y - (s.line ? s.rad : (s.rad || T.podRad)) - 12;
  g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillText(lbl, x + 1, lyy + 1);
  g.fillStyle = danger ? '#ff5a4a' : 'rgb(' + col + ')';
  g.fillText(lbl, x, lyy);
}

/* ------------------------------------------------------------------ weather, drawn in screen space */
function initWeather(b) {
  wxp.length = 0;
  var k = b.weather, n = { rain: 140, storm: 190, acid: 130, blizzard: 220, ashfall: 110, sandstorm: 160, gale: 90, fog: 9, ion: 5 }[k] || 0;
  for (var i = 0; i < n; i++) wxp.push({ x: Math.random(), y: Math.random(), z: 0.5 + Math.random() * 0.8, p: Math.random() * 6.28 });
  b._wxAng = b.wind ? b.wind.a : 0.25;
}

function weather(g, b, dt) {
  var k = b.weather, i, p, x, y;
  if (k === 'clear') return;
  if (k === 'night') {
    if (!dark) { dark = document.createElement('canvas'); dctx = dark.getContext('2d'); }
    var dw = Math.ceil(cw / 3), dh = Math.ceil(ch / 3);
    if (dark.width !== dw || dark.height !== dh) { dark.width = dw; dark.height = dh; }
    dctx.globalCompositeOperation = 'source-over'; dctx.clearRect(0, 0, dw, dh);
    dctx.fillStyle = 'rgba(4,8,26,0.56)'; dctx.fillRect(0, 0, dw, dh);
    dctx.globalCompositeOperation = 'destination-out';
    var lights = [];
    for (i = 0; i < b.units.length; i++) { var u = b.units[i]; if (!u.alive || u.hidden) continue; if (u.side === 0) lights.push([u.x, u.y, u.kind === 'trooper' ? 130 : 80]); else if (!u.idle || b.phase === 'deploy') lights.push([u.x, u.y, u.r * 2 + 26]); }
    for (i = 0; i < b.pods.length; i++) if (b.pods[i].landed) lights.push([b.pods[i].x, b.pods[i].y, 90]);
    for (i = 0; i < rings.length; i++) lights.push([rings[i].x, rings[i].y, rings[i].r * 2.2]);
    for (i = 0; i < b.zones.length; i++) if (b.zones[i].kind === 'fire') lights.push([b.zones[i].x, b.zones[i].y, b.zones[i].r * 2]);
    for (i = 0; i < lights.length; i++) {
      x = (lights[i][0] - cam.x) * cam.s / 3; y = (lights[i][1] - cam.y) * cam.s / 3; var lr = lights[i][2] * cam.s / 3;
      var gr = dctx.createRadialGradient(x, y, lr * 0.15, x, y, lr); gr.addColorStop(0, 'rgba(0,0,0,0.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = gr; dctx.beginPath(); dctx.arc(x, y, lr, 0, 6.2832); dctx.fill();
    }
    g.drawImage(dark, 0, 0, cw, ch);
    return;
  }
  var tint = { rain: 'rgba(40,60,90,0.16)', storm: 'rgba(20,28,50,0.3)', acid: 'rgba(90,130,30,0.16)', fog: 'rgba(215,225,230,0.2)', sandstorm: 'rgba(200,150,80,0.3)',
    blizzard: 'rgba(230,240,250,0.22)', ashfall: 'rgba(50,30,25,0.24)', heat: 'rgba(255,140,40,' + (0.07 + 0.03 * Math.sin(time * 1.5)) + ')', ion: 'rgba(110,60,190,0.14)', gale: 'rgba(200,210,220,0.05)' }[k];
  if (tint) { g.fillStyle = tint; g.fillRect(0, 0, cw, ch); }
  if (k === 'fog' || k === 'ion') {
    for (i = 0; i < wxp.length; i++) {
      p = wxp[i]; p.x += dt * 0.012 * p.z; if (p.x > 1.3) p.x = -0.3;
      x = p.x * cw; y = p.y * ch; var fr = (k === 'fog' ? 0.38 : 0.3) * Math.max(cw, ch) * p.z;
      var fg = g.createRadialGradient(x, y, 0, x, y, fr);
      if (k === 'fog') { fg.addColorStop(0, 'rgba(225,232,236,0.3)'); fg.addColorStop(1, 'rgba(225,232,236,0)'); }
      else { var a = 0.1 + 0.08 * Math.sin(time * 1.3 + p.p); fg.addColorStop(0, (i % 2 ? 'rgba(90,208,224,' : 'rgba(176,122,240,') + a + ')'); fg.addColorStop(1, 'rgba(0,0,0,0)'); }
      g.fillStyle = fg; g.fillRect(x - fr, y - fr, fr * 2, fr * 2);
    }
    if (k === 'ion' && Math.random() < 0.012) flash = Math.max(flash, 0.12);
    return;
  }
  if (k === 'heat') return;
  var ang, spd, len, col, wdt;
  if (k === 'rain' || k === 'storm' || k === 'acid') { ang = 1.25; spd = 1.6; len = 16; wdt = 1; col = k === 'acid' ? 'rgba(170,230,80,0.5)' : 'rgba(170,200,240,0.45)'; }
  else if (k === 'blizzard') { ang = 0.5; spd = 0.9; len = 0; wdt = 2.2; col = 'rgba(255,255,255,0.85)'; }
  else if (k === 'ashfall') { ang = 1.35; spd = 0.12; len = 0; wdt = 2; col = 'rgba(190,180,170,0.6)'; }
  else if (k === 'sandstorm') { ang = 0.08; spd = 1.9; len = 34; wdt = 1.4; col = 'rgba(240,205,140,0.4)'; }
  else { ang = b._wxAng; spd = 2.2; len = 44; wdt = 1; col = 'rgba(235,240,245,0.32)'; }
  var cx = Math.cos(ang), cy = Math.sin(ang);
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = wdt; g.beginPath();
  for (i = 0; i < wxp.length; i++) {
    p = wxp[i];
    p.x += cx * spd * p.z * dt * (ch / cw); p.y += cy * spd * p.z * dt;
    if (k === 'blizzard' || k === 'ashfall') p.x += Math.sin(time * 2 + p.p) * 0.0012;
    if (p.x > 1.05) p.x -= 1.1; if (p.x < -0.05) p.x += 1.1; if (p.y > 1.05) p.y -= 1.1; if (p.y < -0.05) p.y += 1.1;
    x = p.x * cw; y = p.y * ch;
    if (len) { g.moveTo(x, y); g.lineTo(x - cx * len * p.z, y - cy * len * p.z); }
    else g.rect(x, y, wdt * p.z, wdt * p.z);
  }
  if (len) g.stroke(); else g.fill();
}

})(typeof window !== 'undefined' ? window : globalThis);
