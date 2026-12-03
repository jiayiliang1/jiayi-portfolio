// Goldfish pond: colour pond <-> pencil line-art. Embedded version of Jiayi's p5.js sketch.
// Page sets window.POND_W / POND_H / POND_K before loading this file.
const OUT_W = window.POND_W, OUT_H = window.POND_H;
const K = window.POND_K;
const W = OUT_W / K, H = OUT_H / K;
const CW = OUT_W, CH = OUT_H;
const AREA = (CW * CH) / (480 * 640);
const GS = CW / 480;

const PAPER = '#fffbf3';
const WATER = '#bfe0ea';
const INK = 'rgba(30,30,30,0.85)';
const RING = 'rgba(70,95,105,';

let colorG, sketchG, maskG;
let paperG, pencilG, grainG;
let fishes = [], pads = [], ripples = [];
let trans = null;
let mode = 0;
let lastRX = null, lastRY = null, lastRT = -9;
let px = -99999, py = -99999;
let running = true;

function setup() {
  pixelDensity(1);
  const cnv = createCanvas(CW, CH);
  cnv.elt.style.width = '100%';
  cnv.elt.style.height = '100%';
  cnv.elt.style.touchAction = 'pan-y';
  const toXY = e => {
    const r = cnv.elt.getBoundingClientRect();
    px = (e.clientX - r.left) * CW / r.width;
    py = (e.clientY - r.top) * CH / r.height;
  };
  cnv.elt.addEventListener('pointermove', toXY);
  cnv.elt.addEventListener('pointerleave', () => { px = -99999; py = -99999; });
  cnv.elt.addEventListener('pointerdown', e => { toXY(e); startBurst(px, py); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(es => {
      running = es[0].isIntersecting;
      if (running) loop(); else noLoop();
    }).observe(cnv.elt);
  }
  colorG = createGraphics(CW, CH);
  sketchG = createGraphics(CW, CH);
  maskG = createGraphics(CW, CH);
  paperG = createGraphics(CW, CH);
  pencilG = createGraphics(CW, CH);
  grainG = createGraphics(CW, CH);
  noiseSeed(5);
  randomSeed(5);
  buildPaper();
  buildGrain();
  pads = [
    { x: W - 70, y: 120, s: 96, rot: -0.35, ph: 0.0 },
    { x: 70, y: H - 100, s: 102, rot: 0.5, ph: 2.0 },
  ];
  const nFish = 53;
  for (let i = 0; i < nFish; i++) fishes.push(new Fish(i));
}

function nowSec() { return millis() / 1000; }
function curX() { return px; }
function curY() { return py; }

function draw() {
  const t = nowSec();
  const mx = curX() / K, my = curY() / K;
  for (const f of fishes) f.update(t);

  const inside = curX() >= 0 && curX() <= CW && curY() >= 0 && curY() <= CH;
  if (inside && !trans) {
    if (lastRX === null) { lastRX = mx; lastRY = my; }
    const d = dist(mx, my, lastRX, lastRY);
    if (d > 52 && t - lastRT > 0.12) {
      const n = min(3, floor(d / 52));
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        ripples.push({
          x: lerp(lastRX, mx, f), y: lerp(lastRY, my, f), born: t,
          maxR: random(52, 74), life: random(1.8, 2.4),
          ratio: 0.62,
        });
      }
      lastRX = mx; lastRY = my; lastRT = t;
      if (ripples.length > 22) ripples.splice(0, ripples.length - 22);
    }
  } else if (!inside) {
    lastRX = null;
  }
  ripples = ripples.filter(r => t < r.born + r.life);

  let T = null;
  if (trans) {
    const p = (t - trans.born) / trans.life;
    if (p >= 1) { mode = 1 - mode; trans = null; }
    else T = { R: (1 - pow(1 - p, 2.4)) * trans.maxR, p };
  }

  const baseG = mode === 0 ? colorG : sketchG;
  const otherG = mode === 0 ? sketchG : colorG;
  const needOther = ripples.length > 0 || T;

  paintScene(baseG, t, mode);
  image(baseG, 0, 0, CW, CH);

  if (needOther) {
    paintScene(otherG, t, 1 - mode);
    buildMask(t, T);
    const oc = otherG.drawingContext;
    oc.save();
    oc.globalCompositeOperation = 'destination-in';
    otherG.image(maskG, 0, 0, CW, CH);
    oc.restore();
    image(otherG, 0, 0, CW, CH);

    push();
    scale(K);
    for (const r of ripples) drawRippleRings(r, t);
    if (T) drawBurstGlow(T);
    pop();
  }
  if (!window.__pondReady) {
    window.__pondReady = true;
    requestAnimationFrame(() => { try { parent.postMessage({ pondReady: 1 }, '*'); } catch (e) {} });
  }
}

function startBurst(pxx, pyy) {
  if (trans) return;
  if (pxx < 0 || pxx > CW || pyy < 0 || pyy > CH) return;
  const mx = pxx / K, my = pyy / K;
  const t = nowSec();
  const far = Math.max(
    dist(mx, my, 0, 0), dist(mx, my, W, 0),
    dist(mx, my, 0, H), dist(mx, my, W, H)
  ) + 130;
  trans = { x: mx, y: my, born: t, life: 1.9, maxR: far };
  for (const r of ripples) r.life = min(r.life, (t - r.born) + 0.7);
}

function rippleGeom(r, t) {
  const age = t - r.born;
  const grow = 1 - pow(1 - constrain(age / 0.9, 0, 1), 3);
  const s = constrain((r.born + r.life - t) / 1.0, 0, 1);
  const rx = r.maxR * grow * (0.6 + 0.4 * s);
  return { age, s, rx, ry: rx * r.ratio };
}

function buildMask(t, T) {
  maskG.clear();
  const ctx = maskG.drawingContext;
  ctx.save();
  ctx.scale(K, K);
  for (const r of ripples) {
    const g = rippleGeom(r, t);
    if (g.s < 0.02 || g.rx < 2) continue;
    ctx.save();
    ctx.globalAlpha = g.s;
    ctx.translate(r.x, r.y);
    ctx.scale(1, r.ratio);
    const R = g.rx * 1.3;
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(0.5, 'rgba(0,0,0,0.7)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
  if (T && T.R > 2) {
    const feather = 110;
    const inner = max(0, (T.R - feather) / T.R);
    const gr = ctx.createRadialGradient(trans.x, trans.y, 0, trans.x, trans.y, T.R);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(inner, 'rgba(0,0,0,1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(trans.x, trans.y, T.R, 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();
}

function drawRippleRings(r, t) {
  const pr = (t - r.born) / r.life;
  if (pr >= 1) return;
  noFill();
  strokeWeight(mode === 0 ? 1.8 : 1.1);
  for (let k = 0; k < 2; k++) {
    const delay = 0.22 * k;
    const q = constrain((pr - delay) / (1 - delay), 0, 1);
    if (q <= 0) continue;
    const e = 1 - pow(1 - q, 2.2);
    const R = r.maxR * (0.45 + 0.95 * e);
    const a = pow(1 - q, 1.3);
    if (mode === 0) stroke(255, 255, 255, 240 * a);
    else stroke(80, 90, 95, 120 * a);
    ellipse(r.x, r.y, R * 2, R * 2 * r.ratio);
  }
}

function drawBurstGlow(T) {
  noFill();
  stroke(255, 255, 255, 50 * (1 - T.p));
  strokeWeight(22);
  const R = T.R - 55;
  if (R > 4) circle(trans.x, trans.y, R * 2);
}

function paintScene(g, t, m) {
  if (m === 0) {
    g.push();
    g.scale(K);
    paintColor(g, t);
    g.pop();
  } else {
    paintSketch(g, t);
  }
}

function paintColor(g, t) {
  g.noStroke();
  g.fill(WATER);
  g.rect(0, 0, W, H);
  drawGrid(g, t);
  for (const p of pads) drawPadColor(g, p, t, true);
  for (const f of fishes) f.draw(g, 'shadow');
  for (const f of fishes) f.draw(g, 'color');
  for (const p of pads) drawPadColor(g, p, t, false);
}

function paintSketch(g, t) {
  g.image(paperG, 0, 0, CW, CH);
  pencilG.clear();
  pencilG.push();
  pencilG.scale(K);
  for (const f of fishes) f.draw(pencilG, 'sketch');
  for (const p of pads) drawPadSketch(pencilG, p, t);
  pencilG.pop();
  const c = pencilG.drawingContext;
  c.save();
  c.globalCompositeOperation = 'destination-out';
  pencilG.image(grainG, 0, 0, CW, CH);
  c.restore();
  g.image(pencilG, 0, 0, CW, CH);
}

const TILE = 512;

function tileFill(g, tile) {
  const ctx = g.drawingContext;
  const cv = tile.canvas || tile.elt;
  const pat = ctx.createPattern(cv, 'repeat');
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, CW, CH);
  ctx.restore();
}

function buildPaper() {
  const g = paperG;
  g.background('#f6f0e2');
  g.noStroke();
  for (let i = 0; i < 120; i++) {
    g.fill(random([225, 238, 246]), random([215, 228, 238]), random([195, 210, 222]), 16);
    const d = random(60, 220) * GS;
    g.ellipse(random(CW), random(CH), d, d * random(0.6, 1));
  }
  const tile = createGraphics(TILE, TILE);
  tile.clear();
  tile.noStroke();
  const nSpeck = Math.round(9000 * (TILE * TILE) / (480 * 640) / (GS * GS));
  for (let i = 0; i < nSpeck; i++) {
    tile.fill(110, 95, 70, random(8, 38));
    tile.rect(random(TILE), random(TILE), random(0.8, 1.8) * GS, random(0.8, 1.8) * GS);
  }
  tile.noFill();
  tile.strokeWeight(0.6 * GS);
  const nFiber = Math.round(450 * (TILE * TILE) / (480 * 640) / (GS * GS) * 1.5);
  for (let i = 0; i < nFiber; i++) {
    tile.stroke(140, 120, 90, random(10, 30));
    const x = random(TILE), y = random(TILE), a = random(TWO_PI), l = random(5, 16) * GS;
    tile.line(x, y, x + cos(a) * l, y + sin(a) * l);
  }
  tileFill(g, tile);
  tile.remove();
}

function buildGrain() {
  const g = grainG;
  g.clear();
  const tile = createGraphics(TILE, TILE);
  tile.clear();
  tile.noStroke();
  const n = Math.round(32000 * (TILE * TILE) / (480 * 640) / (GS * GS));
  for (let i = 0; i < n; i++) {
    tile.fill(0, random(70, 230));
    tile.rect(random(TILE), random(TILE), random(0.8, 2.0) * GS, random(0.8, 2.0) * GS);
  }
  tileFill(g, tile);
  tile.remove();
}

function pencilLine(g, pts, closed, seed, w) {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  g.noFill();
  g.strokeCap(ROUND);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const wv = w * (0.6 + 0.8 * noise(seed + i * 0.35 + pass * 10));
      const amp = pass ? 1.3 : 0.4;
      const jx = (noise(seed * 2 + i * 0.2 + pass * 5) - 0.5) * amp;
      const jy = (noise(seed * 3 + i * 0.2 + pass * 7) - 0.5) * amp;
      g.stroke(38, 38, 46, pass ? 110 : 215);
      g.strokeWeight(pass ? wv * 0.7 : wv);
      g.line(a[0] + jx, a[1] + jy, b[0] + jx, b[1] + jy);
    }
  }
}

function drawGrid(g, t) {
  const gap = 96;
  g.noFill();
  g.strokeJoin(ROUND);
  for (let j = 0; j * gap < H + gap; j++) {
    const y0 = 40 + j * gap;
    for (const pass of [0, 1]) {
      g.stroke(255, pass === 0 ? 230 : 90);
      g.strokeWeight(pass === 0 ? 2.6 : 5);
      g.beginShape();
      for (let x = -10; x <= W + 10; x += 10) {
        const dy = (noise(x * 0.006, j * 3.1, t * 0.18) - 0.5) * 26 + sin(x * 0.03 + t * 0.9 + j) * 3;
        g.vertex(x, y0 + dy);
      }
      g.endShape();
    }
  }
  for (let i = 0; i * gap < W + gap; i++) {
    const x0 = 30 + i * gap;
    for (const pass of [0, 1]) {
      g.stroke(255, pass === 0 ? 230 : 90);
      g.strokeWeight(pass === 0 ? 2.6 : 5);
      g.beginShape();
      for (let y = -10; y <= H + 10; y += 10) {
        const dx = (noise(i * 2.7 + 40, y * 0.006, t * 0.18) - 0.5) * 26 + sin(y * 0.03 + t * 0.8 + i) * 3;
        g.vertex(x0 + dx, y);
      }
      g.endShape();
    }
  }
}

function padR(a, s, ph, hand) {
  let r = s * (1 + 0.04 * sin(a * 2 + ph) + 0.03 * sin(a * 3 + ph * 1.7) + 0.02 * sin(a * 5 + ph * 2.3));
  if (hand) r *= 1 + (noise(cos(a) * 0.9 + ph * 7, sin(a) * 0.9 + ph * 7) - 0.5) * 0.1;
  return r;
}

function padPts(s, ph, k, hand) {
  const pts = [];
  const half = 0.17;
  const da = hand ? 0.045 : 0.07;
  for (let a = half; a <= TWO_PI - half; a += da) {
    let r = padR(a, s * k, ph, hand);
    const edge = min(a - half, TWO_PI - half - a);
    const soft = constrain(edge / 0.35, 0, 1);
    r *= 0.72 + 0.28 * sqrt(soft);
    pts.push([cos(a) * r, sin(a) * r * 0.88]);
  }
  pts.push([cos(0) * s * k * 0.42, 0]);
  return pts;
}

function drawPadColor(g, p, t, shadowPass) {
  g.push();
  g.translate(p.x, p.y + sin(t * 0.6 + p.ph) * 3);
  g.rotate(p.rot + sin(t * 0.4 + p.ph) * 0.04);
  g.noStroke();
  if (shadowPass) {
    g.translate(9, 13);
    g.fill('rgba(70,150,185,0.30)');
    polygon(g, padPts(p.s, p.ph, 1, false));
  } else {
    g.fill('#2b7a45');
    polygon(g, padPts(p.s, p.ph, 1, false));
    g.fill('#368d52');
    polygon(g, padPts(p.s, p.ph + 1, 0.68, false));
  }
  g.pop();
}

function drawPadSketch(g, p, t) {
  g.push();
  g.translate(p.x, p.y + sin(t * 0.6 + p.ph) * 3);
  g.rotate(p.rot + sin(t * 0.4 + p.ph) * 0.04);
  const outline = padPts(p.s, p.ph, 1, true);
  const seed = 50 + p.ph * 10;

  const ctx = g.drawingContext;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  g.noStroke();
  g.fill(0);
  polygon(g, outline);
  ctx.restore();

  softLine(g, outline, true, seed, 1.7, 'loop');

  const nV = 13;
  for (let k = 0; k < nV; k++) {
    const a0 = 0.55 + (k + noise(seed + k * 1.3) * 0.6) * (TWO_PI - 1.1) / nV;
    const len = p.s * (0.46 + 0.36 * noise(seed * 3 + k * 1.7));
    const wob = noise(seed + k * 5) * TWO_PI;
    const pts = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = a0 + sin(u * PI * 1.3 + wob) * 0.09 + (noise(seed + k * 3 + u * 1.5) - 0.5) * 0.14;
      const r = p.s * 0.06 + len * u;
      pts.push([cos(a) * r, sin(a) * r * 0.88]);
    }
    softLine(g, pts, false, seed + k * 9, 1.2, 'vein');
  }

  const knot = [];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TWO_PI;
    const r = 3 + noise(seed + i) * 1.5;
    knot.push([cos(a) * r, sin(a) * r]);
  }
  softLine(g, knot, true, seed + 77, 1.0, 'loop');

  const rims = [[0.9, 2.1, 0.88], [3.7, 5.0, 0.9]];
  rims.forEach((rm, idx) => {
    const pts = [];
    for (let a = rm[0]; a <= rm[1]; a += 0.05) {
      const r = padR(a, p.s * rm[2], p.ph, true);
      pts.push([cos(a) * r, sin(a) * r * 0.88]);
    }
    softLine(g, pts, false, seed + 120 + idx * 11, 1.1, 'arc');
  });
  g.pop();
}

function softLine(g, pts, closed, seed, w, kind) {
  const n = pts.length;
  const segs = closed ? n : n - 1;
  g.noFill();
  g.strokeCap(ROUND);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < segs; i++) {
      const u = i / max(1, segs - 1);
      let prof = 1;
      if (kind === 'vein') prof = max(0.18, 1.1 - 0.95 * u);
      else if (kind === 'arc') prof = 0.15 + 0.85 * pow(sin(PI * u), 0.7);
      const a = pts[i], b = pts[(i + 1) % n];
      const wv = w * prof * (0.7 + 0.6 * noise(seed + i * 0.12 + pass * 10));
      const jx = (noise(seed * 2 + i * 0.05 + pass * 5) - 0.5) * (pass ? 1.4 : 0.5);
      const jy = (noise(seed * 3 + i * 0.05 + pass * 7) - 0.5) * (pass ? 1.4 : 0.5);
      const al = (pass ? 85 : 205) * (kind === 'loop' ? 1 : (0.45 + 0.55 * sqrt(prof)));
      g.stroke(38, 38, 46, al);
      g.strokeWeight(pass ? wv * 0.65 : wv);
      g.line(a[0] + jx, a[1] + jy, b[0] + jx, b[1] + jy);
    }
  }
}

function polygon(g, pts) {
  g.beginShape();
  for (const p of pts) g.vertex(p[0], p[1]);
  g.endShape(CLOSE);
}

class Fish {
  constructor(i) {
    this.id = i;
    this.x = random(60, W - 60);
    this.y = random(60, H - 60);
    this.a = random(TWO_PI);
    this.sp = random(0.5, 0.95);
    this.len = random(44, 58);
    this.boost = 0;
    const pal = random([
      ['#f2432a', '#c92f27'],
      ['#e8561f', '#d4401f'],
      ['#ee7a2a', '#e0551f'],
      ['#f04a2e', '#eb9aa0'],
      ['#e24a24', '#c92f27'],
    ]);
    this.body = pal[0];
    this.tailCol = pal[1];
    this.shape = this.buildShape();
  }

  buildShape() {
    const L = this.len;
    const r = L * 0.2;
    const cx = L * 0.5 - r;
    const nx = -L * 0.18;
    const n = 12;
    const hwAt = s => 1.1 + (r - 1.1) * pow(cos(s * HALF_PI), 1.3);
    const body = [];
    for (let i = n; i >= 1; i--) {
      const s = i / n;
      body.push([cx - s * (cx - nx), -hwAt(s)]);
    }
    for (let a = -HALF_PI; a <= HALF_PI + 0.001; a += 0.2) {
      body.push([cx + cos(a) * r, sin(a) * r]);
    }
    for (let i = 1; i <= n; i++) {
      const s = i / n;
      body.push([cx - s * (cx - nx), hwAt(s)]);
    }
    const tail = [
      [nx + 2, 0],
      [nx - L * 0.2, -L * 0.15],
      [nx - L * 0.2, L * 0.15],
    ];
    const sketch = body.concat([tail[2], tail[1]]);
    return { body, tail, sketch };
  }

  update(t) {
    this.a += (noise(this.id * 13.1, t * 0.2) - 0.5) * 0.08;
    const m = 70;
    let tx = 0, ty = 0;
    if (this.x < m) tx += 1;
    if (this.x > W - m) tx -= 1;
    if (this.y < m) ty += 1;
    if (this.y > H - m) ty -= 1;
    if (tx || ty) this.a += angDiff(atan2(ty, tx), this.a) * 0.05;

    for (const r of ripples) {
      if (t - r.born > 0.5) continue;
      const dx = this.x - r.x, dy = this.y - r.y;
      if (dx * dx + dy * dy < 110 * 110) {
        this.a += angDiff(atan2(dy, dx), this.a) * 0.06;
        this.boost = max(this.boost, 0.8);
      }
    }
    this.boost *= 0.96;

    const v = this.sp * (1 + this.boost);
    this.x = constrain(this.x + cos(this.a) * v, -20, W + 20);
    this.y = constrain(this.y + sin(this.a) * v, -20, H + 20);
  }

  draw(g, kind) {
    g.push();
    if (kind === 'shadow') g.translate(9, 12);
    g.translate(this.x, this.y);
    g.rotate(this.a);
    if (kind === 'shadow') {
      g.noStroke();
      g.fill('rgba(70,150,185,0.32)');
      polygon(g, this.shape.tail);
      polygon(g, this.shape.body);
    } else if (kind === 'color') {
      g.noStroke();
      g.fill(this.tailCol);
      polygon(g, this.shape.tail);
      g.fill(this.body);
      polygon(g, this.shape.body);
    } else {
      pencilLine(g, this.shape.sketch, true, this.id * 17.3, 1.5);
    }
    g.pop();
  }
}

function angDiff(target, cur) {
  let d = (target - cur) % TWO_PI;
  if (d > PI) d -= TWO_PI;
  if (d < -PI) d += TWO_PI;
  return d;
}
